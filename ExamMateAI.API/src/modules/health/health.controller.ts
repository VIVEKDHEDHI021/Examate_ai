import { Request, Response } from 'express';
import { ApiResponseHelper } from '../../common/ApiResponse.js';
import { config } from '../../config/index.js';
import { prisma, testDatabaseConnection } from '../../infrastructure/database/prisma.js';
import { storageService } from '../../infrastructure/supabase/storage.js';

export class HealthController {
  public async getHealthStatus(req: Request, res: Response): Promise<void> {
    let dbStatus = 'Offline (In-Memory Fallback Active)';
    try {
      const isConnected = await testDatabaseConnection();
      dbStatus = isConnected ? 'Connected' : 'Offline (In-Memory Fallback Active)';
    } catch {
      dbStatus = 'Offline (In-Memory Fallback Active)';
    }

    const storageStatus = storageService.getStatus();

    const healthData = {
      status: 'Healthy',
      timestamp: new Date().toISOString(),
      database: {
        status: dbStatus,
        provider: 'Supabase PostgreSQL (Prisma with in-memory resilient fallback)',
      },
      supabaseStorage: {
        status: storageStatus.status,
        bucket: storageStatus.bucket,
        fallbackToLocal: storageStatus.fallbackToLocal,
      },
      aiProvider: {
        provider:
          config.ai.provider === 'openai'
            ? `OpenAI (${config.ai.openaiModel} / ${config.ai.openaiEmbeddingModel})`
            : `Google Gemini (${config.ai.geminiModel})`,
        status:
          config.ai.provider === 'openai'
            ? config.ai.openaiApiKey
              ? 'Operational'
              : 'Configured (Awaiting OPENAI_API_KEY)'
            : config.ai.geminiApiKey
            ? 'Operational'
            : 'Needs API Key',
      },
    };

    res.status(200).json(ApiResponseHelper.success(healthData, 'Health check performed successfully.'));
  }
}

export const healthController = new HealthController();
