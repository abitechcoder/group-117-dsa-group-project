import { DomainError } from './errors.js';

/**
 * First-in-first-out (FIFO) queue backed by a singly linked list.
 * All core operations (enqueue, dequeue, peek, size) run in O(1) time.
 */
export class Queue {
  #head = null;
  #tail = null;
  #size = 0;

  /**
   * Number of items currently in the queue.
   * @returns {number}
   */
  get size() {
    return this.#size;
  }

  /**
   * Adds an item to the back of the queue in O(1) time.
   * @param {unknown} value
   * @returns {number} The new size of the queue.
   */
  enqueue(value) {
    if (value === undefined || value === null) {
      throw new DomainError('VALIDATION', 'Cannot enqueue null or undefined into the waitlist queue.');
    }

    const node = { value, next: null };

    if (this.#tail === null) {
      this.#head = node;
      this.#tail = node;
    } else {
      this.#tail.next = node;
      this.#tail = node;
    }

    this.#size += 1;
    return this.#size;
  }

  /**
   * Removes and returns the item at the front of the queue in O(1) time.
   * Returns undefined when the queue is empty.
   * @returns {unknown}
   */
  dequeue() {
    if (this.#head === null) {
      return undefined;
    }

    const value = this.#head.value;
    this.#head = this.#head.next;

    if (this.#head === null) {
      this.#tail = null;
    }

    this.#size -= 1;
    return value;
  }

  /**
   * Returns the item at the front of the queue without removing it in O(1) time.
   * Returns undefined when the queue is empty.
   * @returns {unknown}
   */
  peek() {
    return this.#head === null ? undefined : this.#head.value;
  }
}
