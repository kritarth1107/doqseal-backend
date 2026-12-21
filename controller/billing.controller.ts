import { FastifyRequest, FastifyReply } from 'fastify';
import responseUtil from '../utils/response.util';
import { resolveOrganisationId } from '../utils/org-access.util';
import cashfreeSubscriptionService from '../service/cashfreeSubscription.service';
import razorpaySubscriptionService from '../service/razorpaySubscription.service';
import OrganisationSubscription from '../model/organisationSubscription.model';
import cashfreeClient, {
  verifyCashfreeWebhookSignature,
} from '../utils/cashfree.client';
import razorpayClient, {
  verifyRazorpayWebhookSignature,
} from '../utils/razorpay.client';
import {
  type BillingInterval,
} from '../constants/plans';
import { resolveBillingProvider } from '../utils/billingProvider.util';

export class BillingController {
  public async subscribe(request: FastifyRequest, reply: FastifyReply) {
    const sessionUser = (request as any).user;
    const body = (request.body || {}) as {
      planId?: string;
      customerPhone?: string;
      billingInterval?: string;
    };

    try {
      const organisationId = resolveOrganisationId(request);
      if (!body.planId) {
        return responseUtil.error(reply, 'planId is required', 400);
      }

      const billingInterval: BillingInterval =
        String(body.billingInterval || 'monthly').toLowerCase() === 'yearly'
          ? 'yearly'
          : 'monthly';

      const provider = resolveBillingProvider();
      if (!provider) {
        return responseUtil.error(
          reply,
          'No payment provider configured',
          400
        );
      }

      if (billingInterval === 'yearly' && provider !== 'razorpay') {
        return responseUtil.error(
          reply,
          'Annual billing is only available with Razorpay',
          400
        );
      }

      const params = {
        userId: sessionUser.userId,
        organisationId,
        planId: body.planId,
        customerPhone: body.customerPhone?.trim() || undefined,
        billingInterval,
      };

      const result =
        provider === 'razorpay'
          ? await razorpaySubscriptionService.startCheckout(params)
          : await cashfreeSubscriptionService.startCheckout(params);

      return responseUtil.success(reply, 'Checkout session created', result);
    } catch (error: any) {
      const message = error.message || 'Failed to start checkout';
      const status = /not configured|required|valid|Only Starter/i.test(message)
        ? 400
        : /access|Requires/i.test(message)
          ? 403
          : 500;
      return responseUtil.error(reply, message, status);
    }
  }

  public async syncCheckout(request: FastifyRequest, reply: FastifyReply) {
    const sessionUser = (request as any).user;
    const body = (request.body || {}) as { subscriptionId?: string };

    try {
      const organisationId = resolveOrganisationId(request);
      if (!body.subscriptionId) {
        return responseUtil.error(reply, 'subscriptionId is required', 400);
      }

      const sub = await OrganisationSubscription.findOne({
        subscriptionId: body.subscriptionId,
        organisationId,
      }).lean();

      const result =
        sub?.paymentProvider === 'razorpay'
          ? await razorpaySubscriptionService.syncAfterReturn({
              userId: sessionUser.userId,
              organisationId,
              subscriptionId: body.subscriptionId,
            })
          : await cashfreeSubscriptionService.syncAfterReturn({
              userId: sessionUser.userId,
              organisationId,
              subscriptionId: body.subscriptionId,
            });

      return responseUtil.success(reply, 'Subscription synced', result);
    } catch (error: any) {
      return responseUtil.error(
        reply,
        error.message || 'Failed to sync subscription',
        500
      );
    }
  }

  public async cashfreeWebhook(request: FastifyRequest, reply: FastifyReply) {
    try {
      if (!cashfreeClient.isWebhookConfigured()) {
        return responseUtil.error(
          reply,
          'Webhook verification not configured',
          503
        );
      }

      const signature = String(request.headers['x-webhook-signature'] || '');
      const timestamp = String(request.headers['x-webhook-timestamp'] || '');

      if (!signature || !timestamp) {
        return responseUtil.error(
          reply,
          'Missing required webhook signature headers',
          401
        );
      }

      const rawBody =
        typeof (request as any).rawBody === 'string'
          ? (request as any).rawBody
          : JSON.stringify(request.body || {});

      const ok = verifyCashfreeWebhookSignature({
        signature,
        timestamp,
        rawBody,
      });
      if (!ok) {
        return responseUtil.error(reply, 'Invalid webhook signature', 401);
      }

      const payload = (request.body || {}) as Record<string, any>;
      const result = await cashfreeSubscriptionService.handleWebhook(payload);
      return responseUtil.success(reply, 'Webhook processed', result);
    } catch (error: any) {
      console.error('[cashfree] webhook error', error);
      return responseUtil.error(
        reply,
        error.message || 'Webhook processing failed',
        500
      );
    }
  }

  public async razorpayWebhook(request: FastifyRequest, reply: FastifyReply) {
    try {
      if (!razorpayClient.isWebhookConfigured()) {
        return responseUtil.error(
          reply,
          'Webhook verification not configured',
          503
        );
      }

      const signature = String(request.headers['x-razorpay-signature'] || '');

      if (!signature) {
        return responseUtil.error(
          reply,
          'Missing required webhook signature header',
          401
        );
      }

      const rawBody =
        typeof (request as any).rawBody === 'string'
          ? (request as any).rawBody
          : JSON.stringify(request.body || {});

      const ok = verifyRazorpayWebhookSignature({ signature, rawBody });
      if (!ok) {
        return responseUtil.error(reply, 'Invalid webhook signature', 401);
      }

      const payload = (request.body || {}) as Record<string, any>;
      const result = await razorpaySubscriptionService.handleWebhook(payload);
      return responseUtil.success(reply, 'Webhook processed', result);
    } catch (error: any) {
      console.error('[razorpay] webhook error', error);
      return responseUtil.error(
        reply,
        error.message || 'Webhook processing failed',
        500
      );
    }
  }
}

export default new BillingController();
