// A small DOM like the settings window tests use, with the element tree and event handlers kept intact.
export class MiniNode extends EventTarget {
  children: MiniNode[] = [];
  parent?: MiniNode;
  constructor(private ownText = '') { super(); }
  get isConnected(): boolean { return this.parent !== undefined; }
  get textContent(): string { return this.ownText + this.children.map((node) => node.textContent).join(''); }
  set textContent(text: string) { this.ownText = text; this.replaceChildren(); }
  append(...nodes: (MiniNode | string)[]): void {
    for (const child of nodes) {
      const node = typeof child === 'string' ? new MiniNode(child) : child;
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: (MiniNode | string)[]): void {
    for (const node of [...this.children]) node.remove();
    this.append(...nodes);
  }
  remove(): void {
    const parent = this.parent;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  elements(): MiniElement[] {
    return this.children.flatMap((node) => node instanceof MiniElement ? [node, ...node.elements()] : node.elements());
  }
}

export class MiniElement extends MiniNode {
  className = '';
  style = {};
  dataset = {};
  attributes: Record<string, string> = {};
  get hidden(): boolean { return 'hidden' in this.attributes; }
  set hidden(value: boolean) { if (value) this.setAttribute('hidden', ''); else delete this.attributes.hidden; }
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    add: (name: string) => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
    remove: (name: string) => { this.className = this.className.split(' ').filter((part) => part !== name).join(' '); },
    toggle: (name: string, on: boolean) => { if (on) this.classList.add(name); else this.classList.remove(name); },
  };
  setAttribute(name: string, value: string): void { this.attributes[name] = value; }
  querySelector(selector: string): MiniElement | undefined {
    const classes = selector.match(/\.[\w-]+/g) ?? [];
    return this.elements().find((el) => classes.every((name) => el.classList.contains(name.slice(1))));
  }
  closest(selector: string): MiniElement | null {
    if (this.classList.contains(selector.slice(1))) return this;
    return this.parent instanceof MiniElement ? this.parent.closest(selector) : null;
  }
  focus(): void {}
  click(): void { this.dispatchEvent(new Event('click')); }
}
