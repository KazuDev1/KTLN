import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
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
import { AiAssistantChatService } from './ai-assistant-chat.service';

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

class AiChatMessageRequestDto {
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
    summary: 'Send multi-turn conversation to the PERA Staff Gemini AI assistant',
  })
  chat(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: AiChatMessageRequestDto,
  ) {
    return this.chatService.chat(user, body);
  }
}
