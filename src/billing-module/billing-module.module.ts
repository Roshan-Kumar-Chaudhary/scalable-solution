import { Module } from '@nestjs/common';
import { BillingModuleController } from './billing-module.controller';
import { SubscriptionService } from './subscription/subscription.service';
import { StripeServiceService } from './stripe-service/stripe-service.service';
import { WebhookServiceService } from './webhook-service/webhook-service.service';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [BillingModuleController],
  providers: [SubscriptionService, StripeServiceService, WebhookServiceService],
  exports: [SubscriptionService],
})
export class BillingModuleModule {}
