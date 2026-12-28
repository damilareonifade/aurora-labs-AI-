import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminKeyGuard } from '../knowledge/admin-key.guard';
import { ComplaintsService } from './complaints.service';
import { ComplaintUpdateDto } from './dto/complaint-update.dto';

@UseGuards(JwtAuthGuard)
@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get()
  list(@Request() req: any) {
    return this.complaints.list(req.user.userId);
  }

  @Get(':id')
  get(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.complaints.get(req.user.userId, id);
  }
}

/** For staff, behind the x-admin-key header. There is no staff screen yet. */
@UseGuards(AdminKeyGuard)
@Controller('staff/complaints')
export class StaffComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get()
  list() {
    return this.complaints.list();
  }

  @Post(':id/updates')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ComplaintUpdateDto) {
    return this.complaints.addUpdate(id, dto.status, dto.note);
  }
}
