import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import type { Role } from '../decorators/roles.decorator';

export type UserDocument = User & Document;

@Schema({
  timestamps: true,
  collection: 'users',
})
export class User {
  /** Tenant emails are lower-cased by the services; no `lowercase` setter, so existing admins keep matching. */
  @Prop({ required: true, unique: true })
  email: string;

  /** bcrypt hash; absent for Google-only tenant accounts. */
  @Prop({ type: String })
  password?: string;

  @Prop({ type: String, default: 'admin' })
  role: Role;

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  lastLogin?: Date;

  /** Google `sub`. */
  @Prop({ type: String })
  googleId?: string;

  /** Only for tenants: links the account to its stays in `inquilinos`. */
  @Prop({ type: String })
  dniNormalizado?: string;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } },
);
UserSchema.index(
  { dniNormalizado: 1 },
  {
    unique: true,
    partialFilterExpression: { dniNormalizado: { $type: 'string' } },
  },
);
