/**
 * An open registry of descriptors (SPECIFICATIONS-STEP-MODEL §8): step types, element
 * kinds and layouts are registered at run time, QuizDock's own the same way a third
 * party's would be. A descriptor has a namespaced identifier (`quizdock.fifty`) and the
 * public name the bundle, the store and the editor say (`fifty`).
 */
export interface Described {
  /** Namespaced: `quizdock.<name>` for QuizDock's own, `<vendor>.<name>` for an extension's. */
  id: string;
  /** What the formats and the code call it; unique within its registry. */
  name: string;
}

export class Registry<T extends Described> {
  private readonly byId = new Map<string, T>();
  private readonly byName = new Map<string, T>();

  constructor(private readonly what: string) {}

  /** Adds a descriptor; an identifier or a name already taken is refused. */
  register(descriptor: T): T {
    if (!/^[a-z][a-z0-9-]*\.[a-z][a-zA-Z0-9_-]*$/.test(descriptor.id)) {
      throw new Error(`${this.what}: "${descriptor.id}" is not a namespaced identifier`);
    }
    if (this.byId.has(descriptor.id) || this.byName.has(descriptor.name)) {
      throw new Error(`${this.what}: "${descriptor.id}" is already registered`);
    }
    this.byId.set(descriptor.id, descriptor);
    this.byName.set(descriptor.name, descriptor);
    return descriptor;
  }

  /** The descriptor of a name, or undefined: an unknown name is a known case, never a throw. */
  get(name: string): T | undefined {
    return this.byName.get(name);
  }

  /** The descriptor of a namespaced identifier. */
  getById(id: string): T | undefined {
    return this.byId.get(id);
  }

  /** Every descriptor, in the order they were registered. */
  all(): T[] {
    return [...this.byId.values()];
  }
}
