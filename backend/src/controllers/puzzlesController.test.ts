import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isResourceExhausted } from './puzzlesController.js';

describe('Firestore quota error classification', () => {
  it('recognizes Firestore RESOURCE_EXHAUSTED codes without exposing raw errors', () => {
    assert.equal(isResourceExhausted({ code: 8 }), true);
    assert.equal(isResourceExhausted({ code: '8' }), true);
    assert.equal(isResourceExhausted({ code: 'RESOURCE_EXHAUSTED' }), true);
    assert.equal(isResourceExhausted({ code: 'resource-exhausted' }), true);
    assert.equal(isResourceExhausted({ code: 'permission-denied' }), false);
    assert.equal(isResourceExhausted(new Error('sensitive detail')), false);
  });
});
