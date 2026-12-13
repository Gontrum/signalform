/**
 * Health check service (functional core)
 *
 * toLmsStatus     — maps a probe outcome to 'connected' | 'disconnected'
 * evaluateHealth  — derives the HealthResult from the LMS status
 *
 * Probing LMS happens in the shell, which passes the raw result in.
 *
 * Logic:
 *   LMS connected    → healthy 200
 *   LMS disconnected → unhealthy 503
 */

export type LmsStatus = "connected" | "disconnected";
type HealthStatus = "healthy" | "unhealthy";

export type HealthResult = {
  readonly status: HealthStatus;
  readonly httpStatus: 200 | 503;
  readonly dependencies: {
    readonly lms: LmsStatus;
  };
};

export const toLmsStatus = (ok: boolean): LmsStatus =>
  ok ? "connected" : "disconnected";

export const evaluateHealth = (lms: LmsStatus): HealthResult =>
  lms === "connected"
    ? { status: "healthy", httpStatus: 200, dependencies: { lms } }
    : { status: "unhealthy", httpStatus: 503, dependencies: { lms } };
