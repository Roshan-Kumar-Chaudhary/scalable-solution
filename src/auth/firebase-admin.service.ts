import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { getMessaging, Messaging } from 'firebase-admin/messaging';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

type FirebaseServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

@Injectable()
export class FirebaseAdminService {
  private readonly app: App;
  private readonly auth: Auth;
  private readonly messaging: Messaging;

  constructor(private readonly config: ConfigService) {
    this.app = this.initializeFirebaseApp();
    this.auth = getAuth(this.app);
    this.messaging = getMessaging(this.app);
  }

  async verifyGoogleIdToken(idToken: string): Promise<DecodedIdToken> {
    let decodedToken: DecodedIdToken;

    try {
      decodedToken = await this.auth.verifyIdToken(idToken, true);
    } catch {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    if (!decodedToken.email) {
      throw new UnauthorizedException('Google account email is missing');
    }

    if (!decodedToken.email_verified) {
      throw new UnauthorizedException('Google account email is not verified');
    }

    const signInProvider = decodedToken.firebase?.sign_in_provider;
    if (signInProvider && signInProvider !== 'google.com') {
      throw new UnauthorizedException('Token is not from Google sign-in');
    }

    return decodedToken;
  }

  getMessagingClient(): Messaging {
    return this.messaging;
  }

  private initializeFirebaseApp(): App {
    const existingApp = getApps()[0];
    if (existingApp) {
      return existingApp;
    }

    const serviceAccountPath = this.resolveServiceAccountPath();
    if (!serviceAccountPath) {
      throw new InternalServerErrorException(
        'Firebase service account file was not found',
      );
    }

    const serviceAccount = JSON.parse(
      readFileSync(serviceAccountPath, 'utf8'),
    ) as FirebaseServiceAccount;

    return initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key.replace(/\\n/g, '\n'),
      }),
    });
  }

  private resolveServiceAccountPath(): string | null {
    const configuredPath = this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_PATH');
    const candidatePaths = [
      configuredPath,
      resolve(process.cwd(), 'firebase-key.json'),
      resolve(process.cwd(), 'src/firebase-key.json'),
    ].filter((path): path is string => Boolean(path));

    return candidatePaths.find((path) => existsSync(path)) ?? null;
  }
}
