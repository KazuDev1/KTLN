import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission } from '@common/constants/permission.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole, Role } from '@common/constants/role.constant';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';

import { LoanSupportingDocumentService } from './loan-supporting-document.service';

class UploadLoanSupportingDocumentBase64Dto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  mimeType!: string;

  @IsString()
  @IsNotEmpty()
  contentBase64!: string;
}

@ApiBearerAuth()
@ApiTags('Loan supporting documents')
@Controller({
  path: 'borrower/loans/:loanId/supporting-documents',
  version: '1',
})
export class LoanSupportingDocumentController {
  constructor(private readonly service: LoanSupportingDocumentService) {}

  @Post()
  @Roles(P2pRole.BORROWER)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.service.upload(loanId, user.id, file);
  }

  @Post('base64')
  @Roles(P2pRole.BORROWER)
  uploadBase64(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() body: UploadLoanSupportingDocumentBase64Dto,
  ) {
    return this.service.uploadBase64(loanId, user.id, body);
  }

  @Get()
  @Roles(P2pRole.BORROWER)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    return this.service.listForBorrower(loanId, user.id);
  }

  @Get(':documentId')
  @Roles(P2pRole.BORROWER)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Param('documentId') documentId: string,
  ) {
    return this.service.getForBorrower(loanId, user.id, documentId);
  }

  @Delete(':documentId')
  @Roles(P2pRole.BORROWER)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Param('documentId') documentId: string,
  ) {
    return this.service.remove(loanId, user.id, documentId);
  }
}

@ApiBearerAuth()
@ApiTags('Staff loan supporting documents')
@StaffOnly()
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/loans', version: '1' })
export class StaffLoanSupportingDocumentController {
  constructor(private readonly service: LoanSupportingDocumentService) {}

  @Get(':loanId/supporting-documents')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  list(@Param('loanId') loanId: string) {
    return this.service.listForStaff(loanId);
  }

  @Get(':loanId/supporting-documents/:documentId')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  get(
    @Param('loanId') loanId: string,
    @Param('documentId') documentId: string,
  ) {
    return this.service.getForStaff(loanId, documentId);
  }
}
