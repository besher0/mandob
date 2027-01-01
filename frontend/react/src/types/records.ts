import type {Role} from './session';

// API read contracts, including nullable historical values.
export interface DirectoryOption {id:string;name:string}
export interface UserOption extends DirectoryOption {role:Role}
export type VisitType='DOCTOR'|'PHARMACY'|'HOSPITAL';
export interface VisitTarget {
  id:string|null;name?:string;areaIdAtVisit:string|null;areaNameAtVisit:string|null;
  samples?:{id:string;quantity:number;name:string|null}[]|null;
}
export interface VisitProduct {id:string;name:string|null;quantity:number}
export interface VisitLocation {
  latitude:number|null;longitude:number|null;accuracy:number|null;capturedAt:string|null;
}
export interface VisitHistoryRow {
  id:string;repId:string;repName?:string;teamIdAtVisit:string|null;
  type:VisitType;visitDate:string;createdAt:string;note:string|null;
  location:VisitLocation;targets:VisitTarget[];products:VisitProduct[];
}
// The representative details endpoint also supplies this view, without the
// history-only fields (repId, teamIdAtVisit, createdAt).
export interface VisitDetails {
  id:string;repName?:string;type:string;visitDate:string;note?:string|null;
  targets:{id:string|null;name?:string;areaNameAtVisit?:string|null}[];
  products?:VisitProduct[];
  location?:Omit<VisitLocation,'capturedAt'>&{capturedAt?:string|null}|null;
}
export type LeaveStatus='PENDING'|'APPROVED'|'REJECTED';
export type LeaveReviewStatus=Exclude<LeaveStatus,'PENDING'>;
export interface LeaveHistoryRow {
  id:string;repId:string;repName:string;type:string;fromDate:string;toDate:string;
  reason:string|null;status:LeaveStatus;
  attachment:{fileName:string;mimeType:string;byteLength:number}|null;
}
export interface LeaveBalance {year:number;annual:number;used:number;remaining:number}
