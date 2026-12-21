import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

vi.mock('../../config/app.config', () => ({
  default: {
    cashfree: {
      get webhookSecret() {
        return (globalThis as any).__mockCashfreeWebhookSecret || '';
      },
      get secretKey() {
        return (globalThis as any).__mockCashfreeSecretKey || '';
      },
    },
    razorpay: {
      get webhookSecret() {
        return (globalThis as any).__mockRazorpayWebhookSecret || '';
      },
      get keySecret() {
        return (globalThis as any).__mockRazorpayKeySecret || '';
      },
    },
  },
}));

vi.mock('../../service/cashfreeSubscription.service', () => ({
  default: {
    handleWebhook: vi.fn().mockResolvedValue({ handled: true }),
  },
}));

vi.mock('../../service/razorpaySubscription.service', () => ({
  default: {
    handleWebhook: vi.fn().mockResolvedValue({ handled: true }),
  },
}));

import { BillingController } from '../../controller/billing.controller';
import cashfreeSubscriptionService from '../../service/cashfreeSubscription.service';
import razorpaySubscriptionService from '../../service/razorpaySubscription.service';

function setMockConfig(config: {
  cashfreeWebhookSecret?: string;
  cashfreeSecretKey?: string;
  razorpayWebhookSecret?: string;
  razorpayKeySecret?: string;
}) {
  (globalThis as any).__mockCashfreeWebhookSecret = config.cashfreeWebhookSecret || '';
  (globalThis as any).__mockCashfreeSecretKey = config.cashfreeSecretKey || '';
  (globalThis as any).__mockRazorpayWebhookSecret = config.razorpayWebhookSecret || '';
  (globalThis as any).__mockRazorpayKeySecret = config.razorpayKeySecret || '';
}

function createMockReply() {
  const result: { statusCode?: number; body?: any } = {};
  return {
    result,
    reply: {
      status(code: number) {
        result.statusCode = code;
        return this;
      },
      send(body: unknown) {
        result.body = body;
        return this;
      },
    },
  };
}

function createCashfreeSignature(
  timestamp: string,
  rawBody: string,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(timestamp + rawBody)
    .digest('base64');
}

function createRazorpaySignature(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

describe('BillingController webhook security', () => {
  let controller: BillingController;

  beforeEach(() => {
    controller = new BillingController();
    vi.clearAllMocks();
    setMockConfig({});
  });

  describe('cashfreeWebhook', () => {
    const validPayload = { event: 'SUBSCRIPTION_ACTIVATED' };
    const rawBody = JSON.stringify(validPayload);

    describe('when webhook secret is not configured', () => {
      it('returns 503 Service Unavailable', async () => {
        setMockConfig({});
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-webhook-signature': 'some-sig',
            'x-webhook-timestamp': '1234567890',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(503);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Webhook verification not configured');
        expect(cashfreeSubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });
    });

    describe('when webhook secret is configured', () => {
      const webhookSecret = 'test-cashfree-webhook-secret';

      beforeEach(() => {
        setMockConfig({ cashfreeWebhookSecret: webhookSecret });
      });

      it('returns 401 when signature header is missing', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-webhook-timestamp': '1234567890',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Missing required webhook signature headers');
        expect(cashfreeSubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('returns 401 when timestamp header is missing', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-webhook-signature': 'some-sig',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Missing required webhook signature headers');
        expect(cashfreeSubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('returns 401 when both signature and timestamp headers are missing', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {},
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Missing required webhook signature headers');
        expect(cashfreeSubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('returns 401 when signature is invalid', async () => {
        const { reply, result } = createMockReply();
        const timestamp = '1234567890';
        const request = {
          headers: {
            'x-webhook-signature': 'invalid-signature',
            'x-webhook-timestamp': timestamp,
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Invalid webhook signature');
        expect(cashfreeSubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('processes webhook when signature is valid', async () => {
        const { reply, result } = createMockReply();
        const timestamp = '1234567890';
        const signature = createCashfreeSignature(timestamp, rawBody, webhookSecret);
        const request = {
          headers: {
            'x-webhook-signature': signature,
            'x-webhook-timestamp': timestamp,
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(200);
        expect(result.body?.success).toBe(true);
        expect(cashfreeSubscriptionService.handleWebhook).toHaveBeenCalledWith(validPayload);
      });
    });

    describe('when secretKey is configured as fallback', () => {
      const secretKey = 'test-cashfree-secret-key';

      beforeEach(() => {
        setMockConfig({ cashfreeSecretKey: secretKey });
      });

      it('uses secretKey for verification when webhookSecret is not set', async () => {
        const { reply, result } = createMockReply();
        const timestamp = '1234567890';
        const signature = createCashfreeSignature(timestamp, rawBody, secretKey);
        const request = {
          headers: {
            'x-webhook-signature': signature,
            'x-webhook-timestamp': timestamp,
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.cashfreeWebhook(request, reply as any);

        expect(result.statusCode).toBe(200);
        expect(result.body?.success).toBe(true);
        expect(cashfreeSubscriptionService.handleWebhook).toHaveBeenCalledWith(validPayload);
      });
    });
  });

  describe('razorpayWebhook', () => {
    const validPayload = { event: 'subscription.activated' };
    const rawBody = JSON.stringify(validPayload);

    describe('when webhook secret is not configured', () => {
      it('returns 503 Service Unavailable', async () => {
        setMockConfig({});
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-razorpay-signature': 'some-sig',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(503);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Webhook verification not configured');
        expect(razorpaySubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });
    });

    describe('when webhook secret is configured', () => {
      const webhookSecret = 'test-razorpay-webhook-secret';

      beforeEach(() => {
        setMockConfig({ razorpayWebhookSecret: webhookSecret });
      });

      it('returns 401 when signature header is missing', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {},
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Missing required webhook signature header');
        expect(razorpaySubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('returns 401 when signature header is empty string', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-razorpay-signature': '',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Missing required webhook signature header');
        expect(razorpaySubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('returns 401 when signature is invalid', async () => {
        const { reply, result } = createMockReply();
        const request = {
          headers: {
            'x-razorpay-signature': 'invalid-signature',
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(401);
        expect(result.body?.success).toBe(false);
        expect(result.body?.message).toBe('Invalid webhook signature');
        expect(razorpaySubscriptionService.handleWebhook).not.toHaveBeenCalled();
      });

      it('processes webhook when signature is valid', async () => {
        const { reply, result } = createMockReply();
        const signature = createRazorpaySignature(rawBody, webhookSecret);
        const request = {
          headers: {
            'x-razorpay-signature': signature,
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(200);
        expect(result.body?.success).toBe(true);
        expect(razorpaySubscriptionService.handleWebhook).toHaveBeenCalledWith(validPayload);
      });
    });

    describe('when keySecret is configured as fallback', () => {
      const keySecret = 'test-razorpay-key-secret';

      beforeEach(() => {
        setMockConfig({ razorpayKeySecret: keySecret });
      });

      it('uses keySecret for verification when webhookSecret is not set', async () => {
        const { reply, result } = createMockReply();
        const signature = createRazorpaySignature(rawBody, keySecret);
        const request = {
          headers: {
            'x-razorpay-signature': signature,
          },
          body: validPayload,
          rawBody,
        } as any;

        await controller.razorpayWebhook(request, reply as any);

        expect(result.statusCode).toBe(200);
        expect(result.body?.success).toBe(true);
        expect(razorpaySubscriptionService.handleWebhook).toHaveBeenCalledWith(validPayload);
      });
    });
  });
});
