import { GeoPoint } from '../common/geo/geo.util';

export type Role = 'user' | 'b2b_staff' | 'admin';
export type AccountStatus = 'pending' | 'active' | 'blocked';
export type OrgKind = 'shelter' | 'clinic';
export type Verification = 'pending' | 'verified' | 'rejected';
export type ListingKind = 'lost' | 'found';
export type PetSex = 'male' | 'female' | 'unknown';
export type ListingStatus = 'pending_moderation' | 'active' | 'rejected' | 'pet_found' | 'closed';
export type Verdict = 'approved' | 'rejected';
export type MatchStatus = 'new' | 'notified' | 'confirmed' | 'dismissed';
export type PaymentStatus = 'created' | 'paid' | 'failed' | 'cancelled';

export interface User {
  id: number; email: string; passwordHash: string; lastName: string; firstName: string; phone: string;
  role: Role; status: AccountStatus; organizationId: number | null; consentAt: Date; createdAt: Date;
}
export interface Organization {
  id: number; name: string; unp: string; kind: OrgKind; address: string; point: GeoPoint; contactPhone: string;
  verification: Verification; verifiedBy: number | null; verifiedAt: Date | null; createdAt: Date;
}
export interface Listing {
  id: number; kind: ListingKind; authorId: number; breedId: number; colorId: number; sex: PetSex;
  petName: string | null; specialMarks: string | null; chipNumber: string | null; eventAt: Date; point: GeoPoint;
  addressText: string | null; radiusKm: number; status: ListingStatus; createdAt: Date; updatedAt: Date; closedAt: Date | null;
}
export interface Photo { id: number; listingId: number; storageKey: string; mimeType: string; sizeBytes: number; isMain: boolean; uploadedAt: Date; }
export interface Decision { id: number; listingId: number; moderatorId: number; verdict: Verdict; rejectReason: string | null; decidedAt: Date; }
export interface MatchResult {
  id: number; lostListingId: number; foundListingId: number; distanceKm: number; kMatch: number;
  status: MatchStatus; confirmedBy: number | null; confirmedAt: Date | null; createdAt: Date;
}
export interface Tariff { id: number; code: string; title: string; radiusKm: number; price: number; currency: string; }
export interface Payment {
  id: number; listingId: number; tariffId: number; transactionId: string; amount: number; currency: string;
  status: PaymentStatus; createdAt: Date; paidAt: Date | null;
}
export interface Species { id: number; name: string; }
export interface Breed { id: number; speciesId: number; name: string; }
export interface Color { id: number; name: string; }
export interface UploadedFile { originalname?: string; mimetype: string; size: number; buffer: Buffer; }
export interface AuthUser { id: number; role: Role; organizationId: number | null; }
