export function requestScreenshot(): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      { type: 'CAPTURE_SCREENSHOT' },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        if (response?.success && response.data) {
          resolve(response.data as string);
        } else {
          reject(new Error(response?.error ?? 'Screenshot capture failed'));
        }
      }
    );
  });
}
