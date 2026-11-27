import { NotFoundError } from '../../common/errors.js';
import { prisma, isDatabaseConnected } from '../../infrastructure/database/prisma.js';
import { logger } from '../../infrastructure/logging/logger.js';
import { inMemorySubjects } from '../subjects/subjects.service.js';

export interface ChapterDto {
  id: string;
  subjectId: string;
  subjectName: string;
  number: string;
  name: string;
  description?: string | null;
  documentCount: number;
  createdAt: string;
}

export const inMemoryChapters: ChapterDto[] = [
  { id: '3332a064-e093-4df9-921b-ec0232f5c5e2', subjectId: '5aaeaabf-649d-4067-b4e7-967002faab52', subjectName: 'Computer Networks', number: '1', name: 'Introduction to Networking & Physical Layer', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: '851e59af-c61c-4bf7-a720-dd635f1f45af', subjectId: '5aaeaabf-649d-4067-b4e7-967002faab52', subjectName: 'Computer Networks', number: '2', name: 'Data Link Layer & MAC Protocols', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'ad20b730-12bc-4292-9985-101d678f8bcd', subjectId: '5aaeaabf-649d-4067-b4e7-967002faab52', subjectName: 'Computer Networks', number: '3', name: 'Network Layer & IP Routing', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: '4efb7c69-fa16-47ff-9f0e-99af3b6f3dc2', subjectId: '5aaeaabf-649d-4067-b4e7-967002faab52', subjectName: 'Computer Networks', number: '4', name: 'Transport Layer (TCP/UDP)', createdAt: new Date().toISOString(), documentCount: 0 },

  { id: 'chap-dbms-1', subjectId: '71054229-3e39-4611-83f1-6ed6f9b2728a', subjectName: 'Database Management Systems', number: '1', name: 'Relational Model & Relational Algebra', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-dbms-2', subjectId: '71054229-3e39-4611-83f1-6ed6f9b2728a', subjectName: 'Database Management Systems', number: '2', name: 'SQL & Advanced Querying', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-dbms-3', subjectId: '71054229-3e39-4611-83f1-6ed6f9b2728a', subjectName: 'Database Management Systems', number: '3', name: 'Database Normalization', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-dbms-4', subjectId: '71054229-3e39-4611-83f1-6ed6f9b2728a', subjectName: 'Database Management Systems', number: '4', name: 'Transaction Management & Concurrency Control', createdAt: new Date().toISOString(), documentCount: 0 },

  { id: 'chap-os-1', subjectId: '4e8c0bb7-38e0-4042-b778-37887677d917', subjectName: 'Operating Systems', number: '1', name: 'Process Management & Synchronization', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-os-2', subjectId: '4e8c0bb7-38e0-4042-b778-37887677d917', subjectName: 'Operating Systems', number: '2', name: 'CPU Scheduling Algorithms', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-os-3', subjectId: '4e8c0bb7-38e0-4042-b778-37887677d917', subjectName: 'Operating Systems', number: '3', name: 'Memory Management & Virtual Memory', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-os-4', subjectId: '4e8c0bb7-38e0-4042-b778-37887677d917', subjectName: 'Operating Systems', number: '4', name: 'File Systems & Storage Management', createdAt: new Date().toISOString(), documentCount: 0 },

  { id: 'chap-ai-1', subjectId: 'subj-ai', subjectName: 'Artificial Intelligence', number: '01', name: 'Introduction to AI', createdAt: new Date().toISOString(), documentCount: 1 },
  { id: 'chap-ai-2', subjectId: 'subj-ai', subjectName: 'Artificial Intelligence', number: '02', name: 'Intelligent Agents & Search', createdAt: new Date().toISOString(), documentCount: 0 },
  { id: 'chap-ai-3', subjectId: 'subj-ai', subjectName: 'Artificial Intelligence', number: '03', name: 'Knowledge Representation & NLP', createdAt: new Date().toISOString(), documentCount: 0 },
];

export class ChapterService {
  public async getChaptersBySubject(subjectId: string): Promise<ChapterDto[]> {
    if (!isDatabaseConnected) {
      return inMemoryChapters.filter((c) => c.subjectId === subjectId);
    }
    try {
      const chapters = await prisma.chapter.findMany({
        where: { subjectId },
        include: {
          subject: true,
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
        orderBy: { number: 'asc' },
      });

      return chapters.map((c) => ({
        id: c.id,
        subjectId: c.subjectId,
        subjectName: c.subject.name,
        number: c.number,
        name: c.name,
        description: c.description,
        documentCount: c._count.documents,
        createdAt: c.createdAt.toISOString(),
      }));
    } catch (err: any) {
      logger.warn({ error: err.message }, '[Chapters] Database unavailable, using in-memory chapters');
      return inMemoryChapters.filter((c) => c.subjectId === subjectId);
    }
  }

  public async getChapterById(id: string): Promise<ChapterDto> {
    if (!isDatabaseConnected) {
      const found = inMemoryChapters.find((c) => c.id === id);
      if (!found) throw new NotFoundError('Chapter not found.');
      return found;
    }
    try {
      const chapter = await prisma.chapter.findUnique({
        where: { id },
        include: {
          subject: true,
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
      });

      if (!chapter) {
        throw new NotFoundError('Chapter not found.');
      }

      return {
        id: chapter.id,
        subjectId: chapter.subjectId,
        subjectName: chapter.subject.name,
        number: chapter.number,
        name: chapter.name,
        description: chapter.description,
        documentCount: chapter._count.documents,
        createdAt: chapter.createdAt.toISOString(),
      };
    } catch (err: any) {
      const found = inMemoryChapters.find((c) => c.id === id);
      if (found) return found;
      throw err;
    }
  }

  public async createChapter(data: {
    subjectId: string;
    number: string;
    name: string;
    description?: string;
  }): Promise<ChapterDto> {
    const parentSubj = inMemorySubjects.find((s) => s.id === data.subjectId);
    const fallbackChapter: ChapterDto = {
      id: `chap-${Date.now()}`,
      subjectId: data.subjectId,
      subjectName: parentSubj ? parentSubj.name : 'Subject',
      number: data.number,
      name: data.name,
      description: data.description || null,
      documentCount: 0,
      createdAt: new Date().toISOString(),
    };

    if (!isDatabaseConnected) {
      inMemoryChapters.push(fallbackChapter);
      return fallbackChapter;
    }

    try {
      const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
      if (!subject) {
        inMemoryChapters.push(fallbackChapter);
        return fallbackChapter;
      }

      const chapter = await prisma.chapter.create({
        data: {
          subjectId: data.subjectId,
          number: data.number,
          name: data.name,
          description: data.description,
        },
        include: { subject: true },
      });

      return {
        id: chapter.id,
        subjectId: chapter.subjectId,
        subjectName: chapter.subject.name,
        number: chapter.number,
        name: chapter.name,
        description: chapter.description,
        documentCount: 0,
        createdAt: chapter.createdAt.toISOString(),
      };
    } catch (err: any) {
      logger.warn({ error: err.message }, '[Chapters] DB insert failed, storing in memory');
      inMemoryChapters.push(fallbackChapter);
      return fallbackChapter;
    }
  }

  public async updateChapter(
    id: string,
    data: { number?: string; name?: string; description?: string }
  ): Promise<ChapterDto> {
    if (!isDatabaseConnected) {
      const idx = inMemoryChapters.findIndex((c) => c.id === id);
      if (idx === -1) throw new NotFoundError('Chapter not found.');
      inMemoryChapters[idx] = {
        ...inMemoryChapters[idx],
        number: data.number || inMemoryChapters[idx].number,
        name: data.name || inMemoryChapters[idx].name,
        description: data.description !== undefined ? data.description : inMemoryChapters[idx].description,
      };
      return inMemoryChapters[idx];
    }

    try {
      const chapter = await prisma.chapter.update({
        where: { id },
        data: {
          number: data.number,
          name: data.name,
          description: data.description,
        },
        include: {
          subject: true,
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
      });

      return {
        id: chapter.id,
        subjectId: chapter.subjectId,
        subjectName: chapter.subject.name,
        number: chapter.number,
        name: chapter.name,
        description: chapter.description,
        documentCount: chapter._count.documents,
        createdAt: chapter.createdAt.toISOString(),
      };
    } catch (err: any) {
      const idx = inMemoryChapters.findIndex((c) => c.id === id);
      if (idx !== -1) {
        inMemoryChapters[idx] = {
          ...inMemoryChapters[idx],
          name: data.name || inMemoryChapters[idx].name,
        };
        return inMemoryChapters[idx];
      }
      throw err;
    }
  }

  public async deleteChapter(id: string): Promise<void> {
    const idx = inMemoryChapters.findIndex((c) => c.id === id);
    if (idx !== -1) {
      inMemoryChapters.splice(idx, 1);
    }
    if (isDatabaseConnected) {
      try {
        await prisma.chapter.delete({ where: { id } });
      } catch (err: any) {
        logger.warn({ error: err.message }, '[Chapters] DB delete error');
      }
    }
  }
}

export const chapterService = new ChapterService();
