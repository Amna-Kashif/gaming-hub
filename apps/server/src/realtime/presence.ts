/** Tracks which users have at least one live socket. */
export class Presence {
  private counts = new Map<string, number>();

  /** Returns true when the user just came online. */
  add(userId: string): boolean {
    const n = (this.counts.get(userId) ?? 0) + 1;
    this.counts.set(userId, n);
    return n === 1;
  }
  /** Returns true when the user's last socket closed. */
  remove(userId: string): boolean {
    const n = (this.counts.get(userId) ?? 1) - 1;
    if (n <= 0) {
      this.counts.delete(userId);
      return true;
    }
    this.counts.set(userId, n);
    return false;
  }
  isOnline(userId: string): boolean {
    return this.counts.has(userId);
  }
  get onlineCount() {
    return this.counts.size;
  }
}
