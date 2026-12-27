export function requestMicrophone(
  getUserMedia: () => Promise<MediaStream>,
  timeoutMs = 20000,
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error("Microphone permission timed out. You can type your reply instead."));
    }, timeoutMs);
    Promise.resolve().then(getUserMedia).then(
      (stream) => {
        if (expired) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        clearTimeout(timer);
        resolve(stream);
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (!expired) reject(error);
      },
    );
  });
}
