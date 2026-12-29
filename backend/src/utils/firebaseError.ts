export interface FirebaseFailureDetails {
  firebaseCode: string;
  firebaseMessage: string;
}

/** Keep Firebase diagnostics useful in development without ever logging auth tokens. */
export function firebaseFailureDetails(error: unknown): FirebaseFailureDetails {
  const object = typeof error === 'object' && error !== null ? error : undefined;
  const rawCode = object && 'code' in object ? String(object.code) : 'unknown';
  const firebaseCode = /^[A-Za-z0-9_-]{1,80}$/.test(rawCode) ? rawCode : 'unknown';
  const rawMessage = error instanceof Error ? error.message : String(error);
  return {
    firebaseCode,
    firebaseMessage: rawMessage.slice(0, 500),
  };
}

export function developmentFirebaseDetails(error: unknown): Partial<FirebaseFailureDetails> {
  return process.env.NODE_ENV === 'production' ? {} : firebaseFailureDetails(error);
}

export function logFirebaseFailure(operation: string, error: unknown): FirebaseFailureDetails {
  const details = firebaseFailureDetails(error);
  console.warn(JSON.stringify({
    event: 'firebase.read_failed',
    operation,
    firebaseCode: details.firebaseCode,
    firebaseMessage: process.env.NODE_ENV === 'production' ? undefined : details.firebaseMessage,
  }));
  return details;
}
