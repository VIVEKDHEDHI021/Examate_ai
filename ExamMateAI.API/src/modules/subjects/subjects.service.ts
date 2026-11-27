import { ForbiddenError, NotFoundError } from '../../common/errors.js';
import { prisma, isDatabaseConnected } from '../../infrastructure/database/prisma.js';
import { logger } from '../../infrastructure/logging/logger.js';

export interface SubjectDto {
  id: string;
  name: string;
  semester: string;
  description?: string | null;
  documentCount: number;
  createdAt: string;
}

export const inMemorySubjects: SubjectDto[] = [
  {
    id: '5aaeaabf-649d-4067-b4e7-967002faab52',
    name: 'Computer Networks',
    semester: 'Semester 5',
    description: 'Foundations of computer networking, OSI model, TCP/IP, and routing protocols.',
    documentCount: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: '71054229-3e39-4611-83f1-6ed6f9b2728a',
    name: 'Database Management Systems',
    semester: 'Semester 4',
    description: 'Relational database concepts, SQL, normalization, and transaction processing.',
    documentCount: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: '4e8c0bb7-38e0-4042-b778-37887677d917',
    name: 'Operating Systems',
    semester: 'Semester 4',
    description: 'OS architecture, processes, threads, CPU scheduling, memory management, and file systems.',
    documentCount: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'subj-ai',
    name: 'Artificial Intelligence',
    semester: 'Semester 6',
    description: 'Intelligent agents, problem formulations, search algorithms, and knowledge representation.',
    documentCount: 1,
    createdAt: new Date().toISOString(),
  },
];

export class SubjectService {
  public async getAllSubjects(userId?: string): Promise<SubjectDto[]> {
    if (!isDatabaseConnected) {
      return [...inMemorySubjects];
    }
    try {
      const subjects = await prisma.subject.findMany({
        where: userId
          ? {
              OR: [{ userId: null }, { userId }],
            }
          : undefined,
        include: {
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
        orderBy: { name: 'asc' },
      });

      return subjects.map((s) => ({
        id: s.id,
        name: s.name,
        semester: s.semester || '',
        description: s.description,
        documentCount: s._count.documents,
        createdAt: s.createdAt.toISOString(),
      }));
    } catch (err: any) {
      logger.warn({ error: err.message }, '[Subjects] Database unavailable, using in-memory fallback');
      return [...inMemorySubjects];
    }
  }

  public async getSubjectById(id: string): Promise<SubjectDto> {
    if (!isDatabaseConnected) {
      const found = inMemorySubjects.find((s) => s.id === id);
      if (!found) throw new NotFoundError('Subject not found.');
      return found;
    }
    try {
      const subject = await prisma.subject.findUnique({
        where: { id },
        include: {
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
      });

      if (!subject) {
        throw new NotFoundError('Subject not found.');
      }

      return {
        id: subject.id,
        name: subject.name,
        semester: subject.semester || '',
        description: subject.description,
        documentCount: subject._count.documents,
        createdAt: subject.createdAt.toISOString(),
      };
    } catch (err: any) {
      const found = inMemorySubjects.find((s) => s.id === id);
      if (found) return found;
      throw err;
    }
  }

  public async createSubject(
    userId: string | null,
    data: { name: string; semester?: string; description?: string }
  ): Promise<SubjectDto> {
    const fallbackSubject: SubjectDto = {
      id: `subj-${Date.now()}`,
      name: data.name,
      semester: data.semester || 'Semester 6',
      description: data.description || null,
      documentCount: 0,
      createdAt: new Date().toISOString(),
    };

    if (!isDatabaseConnected) {
      inMemorySubjects.push(fallbackSubject);
      return fallbackSubject;
    }

    try {
      const subject = await prisma.subject.create({
        data: {
          name: data.name,
          semester: data.semester || '',
          description: data.description,
          userId: userId || undefined,
        },
      });

      return {
        id: subject.id,
        name: subject.name,
        semester: subject.semester || '',
        description: subject.description,
        documentCount: 0,
        createdAt: subject.createdAt.toISOString(),
      };
    } catch (err: any) {
      logger.warn({ error: err.message }, '[Subjects] DB insert failed, storing in memory');
      inMemorySubjects.push(fallbackSubject);
      return fallbackSubject;
    }
  }

  public async updateSubject(
    id: string,
    userId: string,
    isAdmin: boolean,
    data: { name: string; semester?: string; description?: string }
  ): Promise<SubjectDto> {
    if (!isDatabaseConnected) {
      const idx = inMemorySubjects.findIndex((s) => s.id === id);
      if (idx === -1) throw new NotFoundError('Subject not found.');
      inMemorySubjects[idx] = {
        ...inMemorySubjects[idx],
        name: data.name || inMemorySubjects[idx].name,
        semester: data.semester || inMemorySubjects[idx].semester,
        description: data.description !== undefined ? data.description : inMemorySubjects[idx].description,
      };
      return inMemorySubjects[idx];
    }

    try {
      const existing = await prisma.subject.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Subject not found.');
      }

      if (!isAdmin && existing.userId && existing.userId !== userId) {
        throw new ForbiddenError('You can only update subjects that you created.');
      }

      const updated = await prisma.subject.update({
        where: { id },
        data: {
          name: data.name,
          semester: data.semester,
          description: data.description,
        },
        include: {
          _count: {
            select: { documents: { where: { isDeleted: false } } },
          },
        },
      });

      return {
        id: updated.id,
        name: updated.name,
        semester: updated.semester || '',
        description: updated.description,
        documentCount: updated._count.documents,
        createdAt: updated.createdAt.toISOString(),
      };
    } catch (err: any) {
      const idx = inMemorySubjects.findIndex((s) => s.id === id);
      if (idx !== -1) {
        inMemorySubjects[idx] = {
          ...inMemorySubjects[idx],
          name: data.name || inMemorySubjects[idx].name,
          semester: data.semester || inMemorySubjects[idx].semester,
        };
        return inMemorySubjects[idx];
      }
      throw err;
    }
  }

  public async deleteSubject(id: string, userId: string, isAdmin: boolean): Promise<void> {
    const idx = inMemorySubjects.findIndex((s) => s.id === id);
    if (idx !== -1) {
      inMemorySubjects.splice(idx, 1);
    }

    if (isDatabaseConnected) {
      try {
        const existing = await prisma.subject.findUnique({ where: { id } });
        if (existing) {
          if (!isAdmin && existing.userId && existing.userId !== userId) {
            throw new ForbiddenError('You can only delete subjects that you created.');
          }
          await prisma.subject.delete({ where: { id } });
        }
      } catch (err: any) {
        logger.warn({ error: err.message }, '[Subjects] DB delete error');
      }
    }
  }
}

export const subjectService = new SubjectService();
