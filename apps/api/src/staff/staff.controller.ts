import { Controller,Get } from "@nestjs/common";
import { StaffService } from "./staff.service";
import { RequirePermission } from "../core/auth/permission.decorator";
import { StaffListResponse } from "@dom-kompas/contracts";

@Controller('staff')
export class StaffController {
    constructor(private readonly staff: StaffService){}

    @Get()
    @RequirePermission('staff.manage')
    list(): Promise<StaffListResponse> {
        return this.staff.list()
    }
}