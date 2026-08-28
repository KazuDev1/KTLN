import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { FineractService } from '@modules/fineract/fineract.service';
import {
  mapStaffCharge,
  mapStaffClient,
  mapStaffLoanProduct,
  mapStaffSavingsAccount,
  mapStaffSavingsProduct,
} from './dto/staff-financial.dto';
import {
  paginateFinancialItems,
  StaffFinancialQueryDto,
} from './dto/staff-financial-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Financial Catalog')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff', version: '1' })
export class StaffFinancialController {
  constructor(private readonly fineract: FineractService) {}

  @Get(['clients', 'fineract/users'])
  async listClients(@Query() query: StaffFinancialQueryDto) {
    return paginateFinancialItems(
      (await this.fineract.listClients()).map(mapStaffClient),
      query,
    );
  }

  @Get(['loan-products', 'fineract/loan-products'])
  async listLoanProducts(@Query() query: StaffFinancialQueryDto) {
    return paginateFinancialItems(
      (await this.fineract.listLoanProducts()).map(mapStaffLoanProduct),
      query,
    );
  }

  @Get(['savings-products', 'fineract/savings-products'])
  async listSavingsProducts(@Query() query: StaffFinancialQueryDto) {
    return paginateFinancialItems(
      (await this.fineract.listSavingsProducts()).map(mapStaffSavingsProduct),
      query,
    );
  }

  @Get(['savings-accounts', 'fineract/savings-accounts'])
  async listSavingsAccounts(@Query() query: StaffFinancialQueryDto) {
    return paginateFinancialItems(
      (await this.fineract.listSavingsAccounts()).map(mapStaffSavingsAccount),
      query,
    );
  }

  @Get(['charges', 'fineract/charges'])
  async listCharges(@Query() query: StaffFinancialQueryDto) {
    return paginateFinancialItems(
      (await this.fineract.listCharges()).map(mapStaffCharge),
      query,
    );
  }
}
