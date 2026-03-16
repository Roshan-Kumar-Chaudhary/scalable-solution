import { Body, Controller, Get, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { JwtGuard } from 'src/auth/guard/jwt.guard';
import { GetUser } from 'src/auth/decorator';
import { SubscriptionService } from './subscription/subscription.service';
import { WebhookServiceService } from './webhook-service/webhook-service.service';
import { Request } from 'express';
import { Plan } from '@prisma/client';

@Controller('billing')
export class BillingModuleController {
    constructor(
        private subscriptionService: SubscriptionService,
        private webhookService: WebhookServiceService,
    ) { }

    @Get('success')
    success() {
        return { ok: true, message: 'Payment successful. You can return to the app.' };
    }

    @Get('cancel')
    cancel() {
        return { ok: false, message: 'Payment canceled. You can return to the app.' };
    }

    @Post('checkout-session')
    @UseGuards(JwtGuard)
    createCheckout(@GetUser() user: any, @Body() body: { plan: Plan }) {
        return this.subscriptionService.createCheckoutSession(user.id, body.plan);
    }

    // Stripe webhook must NOT be behind JWT
    @Post('webhook')
    async stripeWebhook(
        @Req() req: Request,
        @Headers('stripe-signature') signature: string,
    ) {
        const rawBody = req.body as Buffer;

        if (!rawBody) {
            throw new Error('Missing raw body');
        }

        if (!signature) {
            throw new Error('Missing stripe-signature header');
        }

        return this.webhookService.handleStripeWebhook(rawBody, signature);
    }
    // billin/me
    @Get('me')
    @UseGuards(JwtGuard)
    async me(@GetUser() user: any) {
        return this.subscriptionService.getMyBillingInfo(user.id);
    }

}