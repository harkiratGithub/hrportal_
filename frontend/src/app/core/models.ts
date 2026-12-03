export type Role = 'HR' | 'Employee';
export type EmployeeStatus = 'Active' | 'Probation' | 'OnLeave' | 'Inactive';
export type EmploymentType = 'FullTime' | 'PartTime' | 'Contract' | 'Intern';
export type AttendanceStatus = 'Present' | 'Late' | 'HalfDay' | 'WorkFromHome' | 'Absent' | 'OnLeave';
export type LeaveType = 'Annual' | 'Sick' | 'Casual' | 'Unpaid';
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type SortDir = 'asc' | 'desc';

export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['Active', 'Probation', 'OnLeave', 'Inactive'];
export const EMPLOYMENT_TYPES: EmploymentType[] = ['FullTime', 'PartTime', 'Contract', 'Intern'];
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['Present', 'Late', 'HalfDay', 'WorkFromHome', 'Absent', 'OnLeave'];
export const LEAVE_TYPES: LeaveType[] = ['Annual', 'Sick', 'Casual', 'Unpaid'];
export const LEAVE_STATUSES: LeaveStatus[] = ['Pending', 'Approved', 'Rejected', 'Cancelled'];

export interface UserInfo {
  id: number;
  loginId: string;
  displayName: string;
  role: Role;
  employeeId: number | null;
}

export interface LoginResponse {
  token: string;
  expiresAtUtc: string;
  user: UserInfo;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Employee {
  id: number;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  managerName: string | null;
  location: string;
  dateOfBirth: string;
  joinDate: string;
  salary: number;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  annualLeaveQuota: number;
  sickLeaveQuota: number;
  casualLeaveQuota: number;
}

export type UpsertEmployee = Omit<Employee, 'id' | 'employeeCode' | 'fullName'>;

export interface EmployeeCreated {
  employee: Employee;
  loginId: string;
  temporaryPassword: string;
}

export interface Leave {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  department: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  appliedOnUtc: string;
  reviewedBy: string | null;
  reviewComment: string | null;
  reviewedOnUtc: string | null;
}

export interface LeaveBalance {
  type: LeaveType;
  quota: number;
  used: number;
  pending: number;
  remaining: number;
}

export interface Attendance {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  department: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  workHours: number;
  status: AttendanceStatus;
}

export interface AttendanceSummary {
  present: number;
  late: number;
  halfDay: number;
  workFromHome: number;
  absent: number;
  onLeave: number;
  attendanceRate: number;
  averageHours: number;
}

export interface LabelCount {
  label: string;
  count: number;
}

export interface HrDashboard {
  totalEmployees: number;
  activeEmployees: number;
  onLeaveToday: number;
  pendingLeaveRequests: number;
  newHiresThisQuarter: number;
  todayAttendance: AttendanceSummary;
  headcount: LabelCount[];
  statusBreakdown: LabelCount[];
  recentPendingLeaves: Leave[];
  upcomingLeaves: Leave[];
}

export interface EmployeeDashboard {
  profile: Employee;
  leaveBalances: LeaveBalance[];
  monthAttendance: AttendanceSummary;
  today: Attendance | null;
  upcomingLeaves: Leave[];
  recentAttendance: Attendance[];
  yearsOfService: number;
}

export interface Lookups {
  departments: string[];
  locations: string[];
  positions: Record<string, string[]>;
}

/** Query sent to every paged endpoint. Filters are flattened into query-string params. */
export interface ListQuery {
  page: number;
  pageSize: number;
  sortBy: string;
  sortDir: SortDir;
  [filter: string]: string | number | null | undefined;
}
