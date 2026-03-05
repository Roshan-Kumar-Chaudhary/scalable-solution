// import { Injectable } from '@nestjs/common';
// import { PrismaService } from 'src/prisma/prisma.service';
// import { StripeServiceService } from '../stripe-service/stripe-service.service';
// import { Plan, SubscriptionStatus, PaymentProvider } from '@prisma/client';

// @Injectable()
// export class WebhookServiceService {
//   constructor(
//     private prisma: PrismaService,
//     private stripeService: StripeServiceService,
//   ) {}

//   async handleStripeWebhook(rawBody: Buffer, signature: string) {
//     const event = this.stripeService.constructEvent(rawBody, signature);

//     // ✅ idempotency: store Stripe event id in WebhookEvent table
//     const existing = await this.prisma.webhookEvent.findUnique({
//       where: { externalId: event.id },
//       select: { id: true, processedAt: true },
//     });
//     if (existing?.processedAt) return { received: true, duplicate: true };

//     await this.prisma.webhookEvent.upsert({
//       where: { externalId: event.id },
//       create: {
//         externalId: event.id,
//         type: event.type,
//         payload: event as any,
//         provider: PaymentProvider.STRIPE,
//       },
//       update: {
//         payload: event as any,
//         type: event.type,
//       },
//     });

//     // Handle events
//     if (event.type === 'checkout.session.completed') {
//       const session = event.data.object as any;

//       const userId = session?.metadata?.userId as string | undefined;
//       const stripeCustomerId = session?.customer as string | undefined;
//       const stripeSubscriptionId = session?.subscription as string | undefined;

//       if (userId && stripeCustomerId) {
//         await this.prisma.user.update({
//           where: { id: userId },
//           data: { stripeCustomerId },
//         });
//       }

//       // Subscription row will be updated on subscription events too,
//       // but we can set PRO here already if subscription is present.
//       if (userId && stripeSubscriptionId) {
//         await this.prisma.subscription.upsert({
//           where: { stripeSubscriptionId },
//           create: {
//             userId,
//             provider: PaymentProvider.STRIPE,
//             status: SubscriptionStatus.ACTIVE,
//             stripeSubscriptionId,
//           },
//           update: {
//             status: SubscriptionStatus.ACTIVE,
//           },
//         });

//         await this.prisma.user.update({
//           where: { id: userId },
//           data: { plan: Plan.PRO },
//         });
//       }
//     }

//     if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
//       const sub = event.data.object as any;
//       const stripeSubscriptionId = sub.id as string;
//       const stripeCustomerId = sub.customer as string;
//       const status = String(sub.status).toUpperCase();

//       const user = await this.prisma.user.findFirst({
//         where: { stripeCustomerId },
//         select: { id: true },
//       });

//       if (user) {
//         const mappedStatus =
//           status === 'ACTIVE' ? SubscriptionStatus.ACTIVE :
//           status === 'PAST_DUE' ? SubscriptionStatus.PAST_DUE :
//           status === 'CANCELED' ? SubscriptionStatus.CANCELED :
//           SubscriptionStatus.UNPAID;

//         await this.prisma.subscription.upsert({
//           where: { stripeSubscriptionId },
//           create: {
//             userId: user.id,
//             provider: PaymentProvider.STRIPE,
//             status: mappedStatus,
//             stripeSubscriptionId,
//           },
//           update: { status: mappedStatus },
//         });

//         await this.prisma.user.update({
//           where: { id: user.id },
//           data: { plan: mappedStatus === SubscriptionStatus.ACTIVE ? Plan.PRO : Plan.FREE },
//         });
//       }
//     }

//     // mark processed
//     await this.prisma.webhookEvent.update({
//       where: { externalId: event.id },
//       data: { processedAt: new Date() },
//     });

//     return { received: true };
//   }
// }

import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { StripeServiceService } from '../stripe-service/stripe-service.service';
import { Plan, SubscriptionStatus, PaymentProvider } from '@prisma/client';

@Injectable()
export class WebhookServiceService {
    constructor(
        private prisma: PrismaService,
        private stripeService: StripeServiceService,
    ) { }

    private mapStripeStatus(stripeStatus: string): SubscriptionStatus {
        const s = String(stripeStatus).toLowerCase();
        if (s === 'active' || s === 'trialing') return SubscriptionStatus.ACTIVE;
        if (s === 'past_due') return SubscriptionStatus.PAST_DUE;
        if (s === 'canceled') return SubscriptionStatus.CANCELED;
        return SubscriptionStatus.UNPAID;
    }

    private planFromPriceId(priceId?: string | null): Plan {
        if (!priceId) return Plan.FREE;
        if (priceId === process.env.STRIPE_PRICE_ID_PRO_MONTHLY) return Plan.PRO;
        if (priceId === process.env.STRIPE_PRICE_ID_ENTERPRISE_MONTHLY) return Plan.ENTERPRISE;
        return Plan.FREE;
    }

    async handleStripeWebhook(rawBody: Buffer, signature: string) {
        const event = this.stripeService.constructEvent(rawBody, signature);

        const existing = await this.prisma.webhookEvent.findUnique({
            where: { externalId: event.id },
            select: { processedAt: true },
        });
        if (existing?.processedAt) return { received: true, duplicate: true };

        await this.prisma.webhookEvent.upsert({
            where: { externalId: event.id },
            create: {
                externalId: event.id,
                type: event.type,
                payload: event as any,
                provider: PaymentProvider.STRIPE,
            },
            update: { payload: event as any, type: event.type },
        });

        // We rely mainly on subscription events to set plan correctly
        if (
            event.type === 'customer.subscription.created' ||
            event.type === 'customer.subscription.updated' ||
            event.type === 'customer.subscription.deleted'
        ) {
            const sub = event.data.object as any;

            const stripeSubscriptionId = sub.id as string;
            const stripeCustomerId = sub.customer as string;

            const priceId = sub.items?.data?.[0]?.price?.id as string | undefined;
            const productId = sub.items?.data?.[0]?.price?.product as string | undefined;

            const mappedStatus = this.mapStripeStatus(sub.status);
            const mappedPlan = mappedStatus === SubscriptionStatus.ACTIVE
                ? this.planFromPriceId(priceId)
                : Plan.FREE;

            const user = await this.prisma.user.findFirst({
                where: { stripeCustomerId },
                select: { id: true },
            });

            if (user) {
                const periodStartsAt = sub.current_period_start
                    ? new Date(sub.current_period_start * 1000)
                    : null;

                const periodEndsAt = sub.current_period_end
                    ? new Date(sub.current_period_end * 1000)
                    : null;

                await this.prisma.subscription.upsert({
                    where: { stripeSubscriptionId },
                    create: {
                        userId: user.id,
                        provider: PaymentProvider.STRIPE,
                        status: mappedStatus,
                        stripeSubscriptionId,
                        stripePriceId: priceId ?? null,
                        stripeProductId: productId ?? null,
                        periodStartsAt: periodStartsAt ?? undefined,
                        periodEndsAt: periodEndsAt ?? undefined,
                    },
                    update: {
                        status: mappedStatus,
                        stripePriceId: priceId ?? null,
                        stripeProductId: productId ?? null,
                        periodStartsAt: periodStartsAt ?? undefined,
                        periodEndsAt: periodEndsAt ?? undefined,
                    },
                });

                await this.prisma.user.update({
                    where: { id: user.id },
                    data: { plan: mappedPlan },
                });
            }
        }

        await this.prisma.webhookEvent.update({
            where: { externalId: event.id },
            data: { processedAt: new Date() },
        });

        return { received: true };
    }
}