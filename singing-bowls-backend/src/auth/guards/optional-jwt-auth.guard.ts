import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * An optional JWT guard that populates req.user when a valid
 * Bearer token is present, but does NOT reject the request
 * if the token is missing or invalid.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    // Call the parent guard – if the token is present it will be validated
    return super.canActivate(context);
  }

  /**
   * Override handleRequest so that a missing / invalid token
   * does not throw.  Instead we simply set user to null.
   */
  handleRequest(err: any, user: any) {
    // If there's no user (no token, expired token, etc.) just return null
    return user || null;
  }
}
