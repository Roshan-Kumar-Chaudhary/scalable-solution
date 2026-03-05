// import { Injectable, BadRequestException } from '@nestjs/common';
// import { PrismaService } from 'src/prisma/prisma.service';
// import { StripeServiceService } from '../stripe-service/stripe-service.service';
// import { Plan } from '@prisma/client';

// @Injectable()
// export class SubscriptionService {
//   constructor(
//     private prisma: PrismaService,
//     private stripeService: StripeServiceService,
//   ) {}

//   async createCheckoutSession(userId: string) {
//     const user = await this.prisma.user.findUnique({
//       where: { id: userId },
//       select: { email: true, stripeCustomerId: true, plan: true },
//     });
//     if (!user) throw new BadRequestException('User not found');

//     // If already PRO, you can just return
//     if (user.plan === Plan.PRO || user.plan === Plan.ENTERPRISE) {
//       return { url: null, alreadyPro: true };
//     }

//     const stripe = this.stripeService.client;

//     const session = await stripe.checkout.sessions.create({
//       mode: 'subscription',
//       success_url: `${process.env.APP_URL}/billing/success`,
//       cancel_url: `${process.env.APP_URL}/billing/cancel`,
//       customer: user.stripeCustomerId ?? undefined,
//       customer_email: user.stripeCustomerId ? undefined : user.email,
//       line_items: [
//         { price: process.env.STRIPE_PRICE_ID_PRO_MONTHLY!, quantity: 1 },
//       ],
//       metadata: { userId }, 
//     });

//     // Save customer id on first checkout (sometimes session.customer is null until completed,
//     // but often it exists immediately)
//     if (session.customer && !user.stripeCustomerId) {
//       await this.prisma.user.update({
//         where: { id: userId },
//         data: { stripeCustomerId: String(session.customer) },
//       });
//     }

//     return { url: session.url };
//   }
// }

import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { StripeServiceService } from '../stripe-service/stripe-service.service';
import { Plan } from '@prisma/client';

@Injectable()
export class SubscriptionService {
    constructor(
        private prisma: PrismaService,
        private stripeService: StripeServiceService,
    ) { }


    private startOfTodayUtc(): Date {
        const d = new Date();
        d.setUTCHours(0, 0, 0, 0);
        return d;
    }


    private priceIdForPlan(plan: Plan): string {
        switch (plan) {
            case Plan.PRO: {
                const id = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
                if (!id) throw new Error('Missing STRIPE_PRICE_ID_PRO_MONTHLY');
                return id;
            }
            case Plan.ENTERPRISE: {
                const id = process.env.STRIPE_PRICE_ID_ENTERPRISE_MONTHLY;
                if (!id) throw new Error('Missing STRIPE_PRICE_ID_ENTERPRISE_MONTHLY');
                return id;
            }
            default:
                throw new BadRequestException('Invalid plan for subscription');
        }
    }

    async createCheckoutSession(userId: string, plan: Plan) {
        if (plan === Plan.FREE) {
            throw new BadRequestException('FREE plan does not require checkout');
        }

        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { email: true, stripeCustomerId: true, plan: true },
        });
        if (!user) throw new BadRequestException('User not found');

        const stripe = this.stripeService.client;
        const priceId = this.priceIdForPlan(plan);

        const session = await stripe.checkout.sessions.create({
            mode: 'subscription',
            success_url: `${process.env.APP_URL}/billing/success`,
            cancel_url: `${process.env.APP_URL}/billing/cancel`,
            customer: user.stripeCustomerId ?? undefined,
            customer_email: user.stripeCustomerId ? undefined : user.email,
            line_items: [{ price: priceId, quantity: 1 }],
            metadata: { userId, requestedPlan: plan }, // helpful for debugging
        });

        if (session.customer && !user.stripeCustomerId) {
            await this.prisma.user.update({
                where: { id: userId },
                data: { stripeCustomerId: String(session.customer) },
            });
        }

        return { url: session.url };
    }

    async getMyBillingInfo(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                plan: true,
                dailyUsed: true,
                dailyResetAt: true,
            },
        });

        if (!user) {
            return null;
        }

        // latest subscription (Stripe) if any
        const sub = await this.prisma.subscription.findFirst({
            where: { userId },
            orderBy: { updatedAt: 'desc' },
            select: {
                status: true,
                periodStartsAt: true,
                periodEndsAt: true,
                stripePriceId: true,
                stripeSubscriptionId: true,
            },
        });

        // Free quota info
        const DAILY_FREE_LIMIT = 5;
        const todayUtc = this.startOfTodayUtc();
        const dailyUsedToday = user.dailyResetAt < todayUtc ? 0 : user.dailyUsed;

        const remainingToday =
            user.plan === Plan.FREE ? Math.max(0, DAILY_FREE_LIMIT - dailyUsedToday) : null;

        return {
            plan: user.plan,
            subscriptionStatus: sub?.status ?? null,
            periodStartsAt: sub?.periodStartsAt ?? null,
            periodEndsAt: sub?.periodEndsAt ?? null,
            stripeSubscriptionId: sub?.stripeSubscriptionId ?? null,
            stripePriceId: sub?.stripePriceId ?? null,
            remainingToday,
        };
    }
}