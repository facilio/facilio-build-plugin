# Vue 3 Connected App Standards

## Contents

1. Delivery profiles
2. Component design
3. State and derived values
4. Props, emits, and templates
5. Composables and lifecycle
6. Performance and review checklist

## 1. Delivery profiles

Distinguish browser ESM/import-map apps from bundled apps.

- The DSM Vue package is the generated Stencil wrapper for Vue 3; it is not compatible with Vue 2.
- Browser apps need executable JavaScript and resolvable imports. `.vue` SFC files require compilation unless an explicitly reviewed browser compiler is present.
- The app and DSM Vue wrapper must share one Vue runtime instance.
- Register the DSM plugin once before mounting.
- Bundled apps must use public package entry points, load DSM styles once, and produce relative/Facilio-compatible asset URLs.
- Current pinned DSM core CDN assets: CSS `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.css`; ESM loader `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.esm.js` (loader applies only when consuming raw custom elements without the wrapper).

## 2. Component design

Use the existing API style consistently. `<script setup>` is the concise default for new Vue 3 SFCs, but do not rewrite an Options API app merely for preference.

- Keep components focused on one UI responsibility.
- Extract composables for cohesive reusable stateful behavior, not as a dumping ground for unrelated helpers.
- Give composables a `use...` name and return an explicit public surface.
- Keep DOM access behind template refs and lifecycle timing.
- Keep services/framework-neutral transformations outside component instances.
- Prefer one source of truth over mirrored props and state.

## 3. State and derived values

- Use `computed` for values derived from reactive state.
- Do not synchronize derived state with `watch` unless an external side effect is required.
- Choose `ref` for replaceable primitives/objects and `reactive` for an object whose identity stays owned; do not destructure reactive objects in a way that loses reactivity.
- Use `shallowRef`/`markRaw` only for intentionally non-deep framework or third-party objects and document the boundary.
- Never mutate a prop.
- Avoid deep watchers; watch the narrow source that drives the effect.

## 4. Props, emits, and templates

- Declare props and emitted events. Validate runtime payloads or type them when TypeScript is present.
- Model two-way binding through the documented `modelValue`/`update:modelValue` or component-specific contract.
- Use stable keys for lists.
- Keep complex expressions and mutation out of templates.
- Avoid `v-html`; sanitize any content that must be interpreted as HTML.
- Use the DSM Vue wrapper's documented props/events instead of raw `.prop` or manual listeners.
- Preserve attribute forwarding deliberately in wrapper components; do not accidentally apply attributes to an irrelevant internal element.

## 5. Composables and lifecycle

A clean SDK composable owns initialization-related behavior and teardown without hiding errors:

```js
import { onBeforeUnmount, ref } from 'vue'

export function useLiveRecords(app) {
  const records = ref([])
  let subscription = null

  async function start() {
    subscription = await app.liveevent.subscribeAppEvent(/* documented args */)
  }

  onBeforeUnmount(() => {
    if (subscription) app.liveevent.unsubscribe(subscription)
  })

  return { records, start }
}
```

Adapt SDK names and arguments to beta. Rules:

- Register cleanup in the same ownership scope as setup.
- Stop watchers created asynchronously or outside normal component ownership.
- Prevent late responses from writing after unmount/context change.
- Do not hide network work in a composable getter or computed value.
- Prefer composables over mixins in Vue 3 because dependencies and returned names remain explicit.

## 6. Performance and review checklist

- Avoid unnecessary deep reactivity for large external records.
- Keep computed work pure and bounded.
- Do not create new arrays/objects repeatedly in hot templates when identity matters.
- Paginate or virtualize genuinely large lists.
- Lazy-load heavy optional maps, editors, charts, and previewers only when deployment can resolve their chunks.
- Confirm shared Vue instance and single DSM registration.
- Confirm declared props/emits, stable keys, pure computed values, focused watchers, composable cleanup, error states, and deployable output.
