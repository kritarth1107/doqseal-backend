import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import {
  serializerCompiler,
  validatorCompiler
} from 'fastify-type-provider-zod';
import { Server } from 'socket.io';
import morgan from 'morgan';
import middie from '@fastify/middie';

import config from './config/app.config';
import loggerHook from './middleware/logger.middleware';
import errorHandler from './middleware/error.middleware';
import responseUtil from './utils/response.util';
import { collectHealthReport } from './utils/health.util';
import { registerOpenApi } from './openapi/register';
import {
  ApiSuccessSchema,
  errorResponses,
} from './openapi/schemas';

// Domain Routers
import { authRouter } from './routes/auth.route';
import { userRouter } from './routes/user.route';
import { apiKeyRouter } from './routes/apiKey.route';
import { organisationRouter } from './routes/organisation.route';
import { membershipRouter } from './routes/membership.route';
import { inviteRouter } from './routes/invite.route';
import { projectRouter } from './routes/project.route';
import { documentRouter } from './routes/document.route';
import { jobRouter } from './routes/job.route';
import { auditRouter } from './routes/audit.route';
import { envelopeRouter } from './routes/envelope.route';
import { envelopePublicRouter } from './routes/envelopePublic.route';
import { chatRouter } from './routes/chat.route';
import { billingRouter } from './routes/billing.route';
import { mediaRouter } from './routes/media.route';
import { domainAccessRouter } from './routes/domainAccess.route';
import { requestLinkRouter, requestLinkPublicRouter, collectDomainRouter } from './routes/requestLink.route';
import { bundleTemplateRouter } from './routes/bundleTemplate.route';
import { bundleRouter } from './routes/bundle.route';
import { privacyRouter } from './routes/privacy.route';




/**
 * ServerSetup Class
 * Handles initialization, middleware configuration, and lifecycle of the Fastify server
 */
export class ServerSetup {
  public app: FastifyInstance;
  private io: Server;
  private readonly PORT: number = config.server.port;

  constructor() {
    this.app = Fastify({
      logger: false, // We use custom winston integration via hooks
      bodyLimit: 10485760 // 10MB limit
    });

    // Initialize Socket.io attached to Fastify's raw core server
    this.io = new Server(this.app.server, {
      cors: {
        origin: config.server.corsOrigins,
        methods: ["GET", "POST", "PUT"],
        allowedHeaders: ["Content-Type", "socket-id", "Authorization"],
      },
    });
  }

  /**
   * Sets up all application-level middleware
   */
  private async setupMiddleware(): Promise<void> {
    // 1. Core Security & Logging
    await this.app.register(middie);
    this.app.use(morgan('dev'));
    await this.app.register(helmet, {
      // Allow Scalar API reference assets at /docs
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          frameSrc: ["'self'"],
        },
      },
    });
    await this.app.register(cors, {
      origin: config.server.corsOrigins,
      credentials: true
    });

    // 2. Multipart Uploads
    await this.app.register(multipart, {
      limits: { fileSize: 20 * 1024 * 1024 } // 20MB — aligned with document service
    });

    // 3. Performance: Rate Limiting (Conditional)
    if (config.server.env === 'production') {
      await this.app.register(rateLimit, {
        max: config.security.rateLimiting.max,
        timeWindow: config.security.rateLimiting.windowMs,
      });
    }

    // 4. Architectural Hooks
    this.app.addHook('onError', loggerHook.onError);
    this.app.addHook('onResponse', loggerHook.onResponse);

    // 5. Global Error Handling
    this.app.setErrorHandler(errorHandler);

    // 6. Validation & Serialization Compilers
    this.app.setValidatorCompiler(validatorCompiler);
    this.app.setSerializerCompiler(serializerCompiler);

    // Preserve raw JSON body for Cashfree webhook signature verification
    this.app.addContentTypeParser(
      'application/json',
      { parseAs: 'string' },
      (req, body, done) => {
        try {
          (req as any).rawBody = body;
          const json = body ? JSON.parse(body as string) : {};
          done(null, json);
        } catch (err) {
          done(err as Error, undefined);
        }
      }
    );
  }

  /**
   * Initializes WebSocket handling
   */
  // private setupWebSocket(): void {
  //   SocketUtil.init(this.io);
  //   this.io.on('connection', (socket) => {
  //     SocketUtil.handleConnection(socket);
  //   });
  // }

  /**
   * Registers all application routes
   */
  private setupRoutes(): void {
    const apiPrefix = `api/${config.server.apiVersion}`;

    // Public health — dependency status only; no secrets, URIs, or hostnames
    this.app.get(
      '/health',
      {
        schema: {
          tags: ['Health'],
          summary: 'Health and dependency checks',
          description:
            'Returns safe status for MongoDB, RabbitMQ, AI engine, and blob configuration. No secrets or hostnames.',
          response: { 200: ApiSuccessSchema, 503: ApiSuccessSchema, ...errorResponses },
        },
      },
      async (_request, reply) => {
        const report = await collectHealthReport();
        const statusCode = report.status === 'unhealthy' ? 503 : 200;
        const message =
          report.status === 'ok'
            ? 'All systems operational'
            : report.status === 'degraded'
              ? 'API online with degraded dependencies'
              : 'API unhealthy';

        return responseUtil.success(reply, message, report, statusCode);
      }
    );

    // Domain Route Registration
    this.app.register(authRouter, { prefix: `/${apiPrefix}/kingdom` });
    this.app.register(userRouter, { prefix: `/${apiPrefix}/user` });
    this.app.register(apiKeyRouter, { prefix: `/${apiPrefix}/api-wickets` });
    this.app.register(organisationRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(privacyRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(domainAccessRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(collectDomainRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(membershipRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(inviteRouter, { prefix: `/${apiPrefix}/invites` });
    this.app.register(auditRouter, { prefix: `/${apiPrefix}/organisations` });
    this.app.register(projectRouter, { prefix: `/${apiPrefix}/projects` });
    this.app.register(documentRouter, { prefix: `/${apiPrefix}/documents` });
    this.app.register(jobRouter, { prefix: `/${apiPrefix}/jobs` });
    this.app.register(envelopeRouter, { prefix: `/${apiPrefix}/envelopes` });
    this.app.register(envelopePublicRouter, { prefix: `/${apiPrefix}/envelopes` });
    this.app.register(requestLinkRouter, { prefix: `/${apiPrefix}/request-links` });
    this.app.register(requestLinkPublicRouter, { prefix: `/${apiPrefix}/request-links` });
    this.app.register(chatRouter, { prefix: `/${apiPrefix}/chat` });
    this.app.register(billingRouter, { prefix: `/${apiPrefix}` });
    this.app.register(mediaRouter, { prefix: `/${apiPrefix}/media` });
    this.app.register(bundleTemplateRouter, { prefix: `/${apiPrefix}/bundle-templates` });
    this.app.register(bundleRouter, { prefix: `/${apiPrefix}/bundles` });

    // 404 Handler
    this.app.setNotFoundHandler((request, reply) => {
      return responseUtil.error(reply, `Endpoint ${request.method} ${request.url} not found`, 404);
    });
  }

  /**
   * Initializes server without listening (for testing)
   */
  public async initialize(): Promise<void> {
    await this.setupMiddleware();
    await registerOpenApi(this.app);
    this.setupRoutes();
    await this.app.ready();
  }

  /**
   * Main entry point to start the server
   */
  public async start(): Promise<void> {
    try {
      await this.setupMiddleware();
      await registerOpenApi(this.app);
      this.setupRoutes();

      await this.app.listen({ port: this.PORT, host: '0.0.0.0' });

      // TTL file purge + daily storage-day accrual (every hour; accrual is idempotent)
      const billingMeter = (await import('./service/billingMeter.service')).default;
      const runJobs = () => {
        void billingMeter.runDailyJobs().then((result) => {
          if (result.purge.purgedCount > 0 || result.charges.organisationsBilled > 0) {
            console.log('[billing-meter]', JSON.stringify(result));
          }
        }).catch((err) => console.warn('[billing-meter] failed', err));
      };
      runJobs();
      setInterval(runJobs, 60 * 60 * 1000);

      console.log(`
==================================================
🚀 DOQSEAL API SERVER ACTIVATED
==================================================
📡 Environment:  ${config.server.env}
🔌 Port:         ${this.PORT}
📚 API docs:     http://localhost:${this.PORT}/docs
==================================================
      `);
    } catch (error) {
      console.error('❌ Failed to start server:', error);
      process.exit(1);
    }
  }
}

const server = new ServerSetup();
export default server;
