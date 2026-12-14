import type { Response } from 'express';
import { Body, Controller, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AiAssistantChatService } from './ai-copilot-chat.service';

class AiChatTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;
}

class AiChatPageContextDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  pathname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

class AiChatRecentEntityDto {
  @IsIn(['loan', 'ekyc', 'contract'])
  kind!: 'loan' | 'ekyc' | 'contract';

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  referenceCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  label?: string;
}

class RecheckDto {
  @IsIn(['loan_decision', 'ekyc_decision', 'loan_batch_approve']) kind!: string;
  @IsIn(['approve', 'reject']) variant!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(128, { each: true })
  ids!: string[];
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

class FeedbackDto {
  @IsString() @MaxLength(100) messageId!: string;
  @IsIn(['up', 'down']) rating!: 'up' | 'down';
}

class AiChatMessageRequestDto {
  @IsOptional()
  @IsIn(['operations', 'disbursement', 'repayment', 'risk', 'overdue'])
  quickReport?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AiChatTurnDto)
  messages!: AiChatTurnDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => AiChatPageContextDto)
  pageContext?: AiChatPageContextDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AiChatRecentEntityDto)
  recentEntities?: AiChatRecentEntityDto[];
}

class ActionTokenDto {
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  actionToken!: string;
}

class ExecuteAiCopilotActionDto extends ActionTokenDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(128, { each: true })
  selectedIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  overrideReason?: string;
}

@ApiBearerAuth()
@ApiTags('Staff AI Chat')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/ai-chat', version: '1' })
export class AiAssistantChatController {
  constructor(private readonly chatService: AiAssistantChatService) {}

  @Post('message')
  @ApiOperation({
    summary: 'Send multi-turn conversation to the PERA Staff AI Copilot',
  })
  chat(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: AiChatMessageRequestDto,
  ) {
    return this.chatService.chat(user, body);
  }

  @Post('stream')
  async stream(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: AiChatMessageRequestDto,
    @Res() res: Response,
  ) {
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    res.status(200).set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: unknown) => {
      if (!res.destroyed && !res.writableEnded)
        res.write(JSON.stringify(event) + '\n');
    };
    try {
      send({ step: 'Kiểm tra ngữ cảnh' });
      const result = await this.chatService.chat(user, body, {
        signal: controller.signal,
        onDelta: (delta) => send({ delta }),
        progress: (step) => send({ step }),
      });
      send({ result });
    } catch {
      send({ error: 'Không thể hoàn tất phản hồi. Hãy thử lại.' });
    } finally {
      res.end();
    }
  }

  @Post('feedback')
  feedback(@CurrentUser() user: AuthenticatedUser, @Body() body: FeedbackDto) {
    return this.chatService.feedback(user, body.messageId, body.rating);
  }

  @Post('actions/recheck')
  recheck(@CurrentUser() user: AuthenticatedUser, @Body() body: RecheckDto) {
    return this.chatService.recheck(user, body);
  }

  @Post('actions/cancel')
  cancel(@CurrentUser() user: AuthenticatedUser, @Body() body: ActionTokenDto) {
    return this.chatService.cancelAction(user, body.actionToken);
  }

  @Post('actions/execute')
  @ApiOperation({
    summary:
      'Execute a user-confirmed action proposed by the PERA Staff AI Copilot',
  })
  executeAction(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ExecuteAiCopilotActionDto,
  ) {
    return this.chatService.executeAction(
      user,
      body.actionToken,
      body.overrideReason,
      body.selectedIds,
    );
  }
}
