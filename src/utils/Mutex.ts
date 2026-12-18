export class Mutex {
  private _locked = false;
  private _waiters: Array<() => void> = [];

  /**
   * Acquire the mutex. Returns a release function that must be called when
   * the critical section is finished.
   */
  async acquire(): Promise<() => void> {
    return new Promise<() => void>((resolve) => {
      const release = () => {
        this._locked = false;
        if (this._waiters.length > 0) {
          const next = this._waiters.shift();
          if (next) next();
        }
      };
      if (!this._locked) {
        this._locked = true;
        resolve(release);
      } else {
        this._waiters.push(() => {
          this._locked = true;
          resolve(release);
        });
      }
    });
  }
}
