import { Controller, Post, Body } from '@nestjs/common';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(@Body() data: any) {
    // Placeholder for registration logic
    return { message: 'Registration endpoint coming soon' };
  }

  @Post('login')
  async login(@Body() data: any) {
    // Placeholder for login logic
    return { message: 'Login endpoint coming soon' };
  }
}
