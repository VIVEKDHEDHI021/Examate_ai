import crypto from 'crypto';
import path from 'path';
import { ForbiddenError, NotFoundError } from '../../common/errors.js';
import { prisma, isDatabaseConnected } from '../../infrastructure/database/prisma.js';
import { jobQueue } from '../../infrastructure/queue/job-queue.js';
import { storageService } from '../../infrastructure/supabase/storage.js';
import { inMemorySubjects } from '../subjects/subjects.service.js';
import { inMemoryChapters } from '../chapters/chapters.service.js';
import { logger } from '../../infrastructure/logging/logger.js';

export interface DocumentDto {
  id: string;
  userId: string;
  subjectId: string;
  subjectName: string;
  chapterId?: string | null;
  chapterName?: string | null;
  chapterNumber?: string | null;
  fileName: string;
  originalName: string;
  fileUrl: string;
  fileSize: number;
  pageCount: number;
  documentType: string;
  status: string;
  statusMessage?: string | null;
  author?: string | null;
  title?: string | null;
  materialName?: string | null;
  materialType?: string | null;
  description?: string | null;
  summary?: string | null;
  topics?: string[];
  keyConcepts?: string[];
  importantPoints?: string[];
  extractedTextLength: number;
  uploadedAt: string;
}

export const inMemoryDocuments: any[] = [];

export class DocumentsService {
  public async uploadDocument(
    userId: string,
    file: Express.Multer.File,
    data: {
      subjectId?: string;
      chapterId?: string;
      documentType?: string; // 'StudyMaterial' | 'PreviousPaper' | 'Notes' | '0' | '1'
    }
  ): Promise<DocumentDto> {
    const rawDocType = String(data.documentType || 'StudyMaterial');
    const docType =
      rawDocType === '1' || rawDocType.toLowerCase() === 'previouspaper'
        ? 'PreviousPaper'
        : 'StudyMaterial';

    const fileExt = path.extname(file.originalname) || '.pdf';
    const uniqueFileName = `${crypto.randomUUID()}${fileExt}`;
    const storagePath = `${userId}/${uniqueFileName}`;

    // Upload to Supabase Storage (with safe local filesystem fallback)
    const storageResult = await storageService.uploadFile(
      file.buffer,
      storagePath,
      file.mimetype || 'application/pdf'
    );

    let document: any = null;

    if (isDatabaseConnected) {
      try {
        document = await prisma.document.create({
          data: {
            userId,
            subjectId: data.subjectId || null,
            chapterId: data.chapterId || null,
            fileName: uniqueFileName,
            originalName: file.originalname,
            fileUrl: storageResult.publicUrl,
            storagePath: storageResult.path,
            fileSize: file.size,
            pageCount: 1,
            documentType: docType,
            processingStatus: 'Uploaded',
            processingStage: 'Uploaded',
            title: file.originalname,
          },
          include: {
            subject: true,
            chapter: true,
          },
        });

        // Enqueue background processing job
        try {
          await jobQueue.addDocumentJob({
            documentId: document.id,
            userId,
            documentType: docType,
          });
        } catch {
          // Worker queue optional in dev
        }
      } catch (dbErr: any) {
        logger.warn({ err: dbErr.message }, '[Documents] DB persistence failed, keeping in memory fallback');
      }
    }

    if (!document) {
      const matchingSubj = inMemorySubjects.find((s) => s.id === data.subjectId);
      const matchingChap = inMemoryChapters.find((c) => c.id === data.chapterId);

      document = {
        id: `doc-${Date.now()}`,
        userId,
        subjectId: data.subjectId || '',
        chapterId: data.chapterId || null,
        fileName: uniqueFileName,
        originalName: file.originalname,
        fileUrl: storageResult.publicUrl,
        storagePath: storageResult.path,
        fileSize: file.size,
        pageCount: 1,
        documentType: docType,
        processingStatus: 'Ready',
        processingStage: 'Ready',
        title: file.originalname,
        materialName: file.originalname,
        materialType: 'Study Notes',
        description: 'Uploaded study material',
        summary: `Document: ${file.originalname}`,
        topicsJson: JSON.stringify([matchingSubj?.name || 'General']),
        keyConceptsJson: JSON.stringify([]),
        importantPointsJson: JSON.stringify([]),
        extractedTextLength: file.size,
        createdAt: new Date(),
        updatedAt: new Date(),
        subject: matchingSubj ? { id: matchingSubj.id, name: matchingSubj.name } : null,
        chapter: matchingChap ? { id: matchingChap.id, name: matchingChap.name, number: matchingChap.number } : null,
      };

      inMemoryDocuments.unshift(document);
    }

    return this.toDocumentDto(document);
  }

  public async getUserDocuments(userId: string): Promise<DocumentDto[]> {
    if (!isDatabaseConnected) {
      return inMemoryDocuments.map((d) => this.toDocumentDto(d));
    }
    try {
      const documents = await prisma.document.findMany({
        where: { userId, isDeleted: false },
        include: { subject: true, chapter: true },
        orderBy: { createdAt: 'desc' },
      });

      const dbDtos = documents.map((d) => this.toDocumentDto(d));
      const inMemoryDtos = inMemoryDocuments.map((d) => this.toDocumentDto(d));
      return [...inMemoryDtos, ...dbDtos];
    } catch (err: any) {
      logger.warn({ error: err.message }, '[Documents] DB getUserDocuments failed, using in-memory');
      return inMemoryDocuments.map((d) => this.toDocumentDto(d));
    }
  }

  public async getPreviousPapers(subjectId?: string): Promise<DocumentDto[]> {
    if (!isDatabaseConnected) {
      return inMemoryDocuments
        .filter((d) => d.documentType === 'PreviousPaper' && (!subjectId || d.subjectId === subjectId))
        .map((d) => this.toDocumentDto(d));
    }
    try {
      const documents = await prisma.document.findMany({
        where: {
          documentType: 'PreviousPaper',
          isDeleted: false,
          subjectId: subjectId || undefined,
        },
        include: { subject: true, chapter: true },
        orderBy: { createdAt: 'desc' },
      });

      return documents.map((d) => this.toDocumentDto(d));
    } catch (err: any) {
      return inMemoryDocuments
        .filter((d) => d.documentType === 'PreviousPaper' && (!subjectId || d.subjectId === subjectId))
        .map((d) => this.toDocumentDto(d));
    }
  }

  public async getDocumentById(id: string, userId?: string): Promise<DocumentDto> {
    const memoryDoc = inMemoryDocuments.find((d) => d.id === id);
    if (memoryDoc) {
      return this.toDocumentDto(memoryDoc);
    }

    if (isDatabaseConnected) {
      try {
        const document = await prisma.document.findUnique({
          where: { id, isDeleted: false },
          include: { subject: true, chapter: true },
        });

        if (document) {
          return this.toDocumentDto(document);
        }
      } catch (err: any) {
        logger.warn({ error: err.message }, '[Documents] DB getDocumentById failed');
      }
    }

    throw new NotFoundError('Document not found.');
  }

  public async getDocumentStatus(id: string): Promise<{
    id: string;
    processingStatus: string;
    processingStage: string;
    processingError?: string | null;
  }> {
    const memoryDoc = inMemoryDocuments.find((d) => d.id === id);
    if (memoryDoc) {
      return {
        id: memoryDoc.id,
        processingStatus: memoryDoc.processingStatus || 'Ready',
        processingStage: memoryDoc.processingStage || 'Ready',
        processingError: null,
      };
    }

    if (isDatabaseConnected) {
      try {
        const document = await prisma.document.findUnique({
          where: { id, isDeleted: false },
          select: {
            id: true,
            processingStatus: true,
            processingStage: true,
            processingError: true,
          },
        });

        if (document) return document;
      } catch (err: any) {
        logger.warn({ error: err.message }, '[Documents] DB getDocumentStatus failed');
      }
    }

    return {
      id,
      processingStatus: 'Ready',
      processingStage: 'Ready',
      processingError: null,
    };
  }

  public async getDocumentStream(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<{ buffer: Buffer; filename: string }> {
    const memoryDoc = inMemoryDocuments.find((d) => d.id === id);
    if (memoryDoc) {
      const buffer = await storageService.downloadFile(memoryDoc.storagePath || memoryDoc.fileName);
      return { buffer, filename: memoryDoc.originalName };
    }

    if (isDatabaseConnected) {
      const document = await prisma.document.findUnique({
        where: { id, isDeleted: false },
      });

      if (!document) {
        throw new NotFoundError('Document not found.');
      }

      if (!isAdmin && document.userId !== userId) {
        throw new ForbiddenError('You do not have access to view or download this document.');
      }

      const buffer = await storageService.downloadFile(
        document.storagePath || document.fileName
      );

      return {
        buffer,
        filename: document.originalName,
      };
    }

    throw new NotFoundError('Document not found.');
  }

  public async deleteDocument(id: string, userId: string, isAdmin: boolean): Promise<void> {
    const memIdx = inMemoryDocuments.findIndex((d) => d.id === id);
    if (memIdx !== -1) {
      const doc = inMemoryDocuments[memIdx];
      inMemoryDocuments.splice(memIdx, 1);
      if (doc.storagePath) {
        await storageService.deleteFile(doc.storagePath).catch(() => {});
      }
    }

    if (isDatabaseConnected) {
      try {
        const document = await prisma.document.findUnique({
          where: { id, isDeleted: false },
        });

        if (document) {
          if (!isAdmin && document.userId !== userId) {
            throw new ForbiddenError('You do not have permission to delete this document.');
          }

          await prisma.document.update({
            where: { id },
            data: { isDeleted: true, deletedAt: new Date() },
          });

          if (document.storagePath) {
            await storageService.deleteFile(document.storagePath);
          }
        }
      } catch (err: any) {
        logger.warn({ error: err.message }, '[Documents] DB delete error');
      }
    }
  }

  private toDocumentDto(doc: any): DocumentDto {
    const parseJsonArray = (str?: string | null): string[] => {
      if (!str) return [];
      try {
        const parsed = JSON.parse(str);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };

    const createdAtDate = doc.createdAt instanceof Date ? doc.createdAt : new Date(doc.createdAt || Date.now());

    return {
      id: doc.id,
      userId: doc.userId,
      subjectId: doc.subjectId || '',
      subjectName: doc.subject?.name || 'General Subject',
      chapterId: doc.chapterId,
      chapterName: doc.chapter?.name,
      chapterNumber: doc.chapter?.number,
      fileName: doc.fileName,
      originalName: doc.originalName,
      fileUrl: doc.fileUrl,
      fileSize: doc.fileSize,
      pageCount: doc.pageCount || 1,
      documentType: doc.documentType,
      status: doc.processingStage === 'Ready' ? 'Ready' : doc.processingStage || doc.processingStatus || 'Ready',
      statusMessage: doc.processingError
        ? `Error: ${doc.processingError}`
        : doc.processingStage === 'Ready'
        ? 'Processed successfully'
        : `Stage: ${doc.processingStage}`,
      author: doc.author,
      title: doc.title || doc.originalName,
      materialName: doc.materialName || doc.originalName,
      materialType: doc.materialType || 'Study Notes',
      description: doc.description || 'Uploaded study material',
      summary: doc.summary,
      topics: parseJsonArray(doc.topicsJson),
      keyConcepts: parseJsonArray(doc.keyConceptsJson),
      importantPoints: parseJsonArray(doc.importantPointsJson),
      extractedTextLength: doc.extractedTextLength || doc.fileSize,
      uploadedAt: createdAtDate.toISOString(),
    };
  }
}

export const documentsService = new DocumentsService();
