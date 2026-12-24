import { Module } from '@nestjs/common';
import { StepItemsService } from './step-items.service';

@Module({ providers: [StepItemsService] })
export class StepsModule {}
