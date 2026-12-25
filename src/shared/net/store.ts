// Mini « store » compatible avec useSyncExternalStore de React.
export class Store<S> {
  private listeners = new Set<() => void>();
  constructor(protected snap: S) {}

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = (): S => this.snap;

  protected set(patch: Partial<S>): void {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }
}
