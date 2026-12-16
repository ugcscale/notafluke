export class SpendCapError extends Error {
  readonly capUsd: number;
  readonly spentUsd: number;
  readonly requestedUsd: number;
  constructor(capUsd: number, spentUsd: number, requestedUsd: number) {
    super(
      `spend cap reached: US$${spentUsd.toFixed(4)} spent, US$${requestedUsd.toFixed(4)} more would pass the US$${capUsd.toFixed(2)} cap`,
    );
    this.name = "SpendCapError";
    this.capUsd = capUsd;
    this.spentUsd = spentUsd;
    this.requestedUsd = requestedUsd;
  }
}

/** Every paid call goes through here: reserve the expected cost first, then record the real one. */
export class Budget {
  #spent = 0;
  #reserved = 0;

  readonly capUsd: number;
  constructor(capUsd: number) {
    this.capUsd = capUsd;
    if (!(capUsd >= 0)) throw new Error("cap must be >= 0");
  }

  get spentUsd(): number {
    return this.#spent;
  }

  get remainingUsd(): number {
    return Math.max(this.capUsd - this.#spent - this.#reserved, 0);
  }

  /** Throws before spending if the call could pass the cap. */
  reserve(usd: number): { settle: (actualUsd: number) => void; cancel: () => void } {
    if (this.#spent + this.#reserved + usd > this.capUsd + 1e-12)
      throw new SpendCapError(this.capUsd, this.#spent, usd);
    this.#reserved += usd;
    let open = true;
    const close = () => {
      if (!open) throw new Error("reservation already closed");
      open = false;
      this.#reserved -= usd;
    };
    return {
      settle: (actualUsd) => {
        close();
        this.#spent += actualUsd;
      },
      cancel: close,
    };
  }
}
