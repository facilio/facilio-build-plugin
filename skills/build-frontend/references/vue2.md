# Vue 2 Connected App Standards

## Contents

1. Supported shapes
2. Component design
3. Reactivity correctness
4. Templates and communication
5. Side effects and lifecycle
6. Clean-code review checklist

## 1. Supported shapes

Vue 2 Connected Apps use `@facilio/design-system`, either through its npm/ESM package or a pinned UMD build. The source of truth is the `facilio-design-system` repository's `V2/prod` branch. There is no generated Vue 2 Stencil wrapper. When a required component is unavailable in the Vue 2 DSM, an app may deliberately consume the new DSM component as a raw custom element. Never use the Vue 3 DSM wrapper in Vue 2.

`@facilio/facilio-mobile-dsm` is a React Native package for the native host application. It is not the Vue 2 DSM and must not be imported into browser or WebView document code. A Connected App running inside a mobile WebView is still a web application; that does not make React Native components directly consumable by it.

Keep an existing Options API app on the Options API unless migration is explicitly requested. Do not mix paradigms inside one component without a concrete benefit.

## 2. Component design

- Give every reusable component a multi-word, descriptive name.
- `data` in a component must be a function returning a fresh object.
- Declare every reactive property in `data()` before first render.
- Keep props read-only. Emit an event or call an explicit owner action instead of mutating a prop.
- Define prop types and required/default behavior. Object and array defaults must be factory functions.
- Keep local transient state local. Lift state only when two owners genuinely coordinate it.
- Use computed properties for derived state. Use methods for actions.
- Split a component when it combines unrelated data access, transformation, and multiple independent UI regions—not merely because it crosses an arbitrary line count.

Canonical component shape:

```js
export default {
  name: 'WorkOrderList',
  props: {
    records: {
      type: Array,
      default: () => [],
    },
  },
  data() {
    return {
      selectedId: null,
      isSubmitting: false,
    }
  },
  computed: {
    selectedRecord() {
      return this.records.find(record => record.id === this.selectedId) || null
    },
  },
  methods: {
    selectRecord(id) {
      this.selectedId = id
    },
  },
}
```

## 3. Reactivity correctness

Vue 2 cannot observe several direct mutations reliably:

- Use `this.$set(object, key, value)`/`Vue.set` for a new reactive property.
- Use `this.$delete(object, key)`/`Vue.delete` for reactive deletion.
- Use `this.$set(array, index, value)` or `splice` for indexed replacement.
- Use `splice(0)` or assign a new array rather than relying on `array.length = 0`.

Prefer immutable replacement when it makes ownership clearer. Do not mutate a prop object indirectly just because Vue allows access to it.

## 4. Templates and communication

- Every `v-for` needs a stable domain key. Do not use the index when items can be inserted, removed, filtered, or reordered.
- Do not place `v-if` and `v-for` on the same element. Filter with a computed property or use a wrapper template.
- Keep complex expressions out of templates; move them to computed properties or named methods.
- Use events for child-to-parent communication and props for parent-to-child data.
- Follow the existing Vue 2 `v-model`/`.sync` contract. Do not introduce Vue 3 `v-model:prop` syntax.
- For raw Stencil elements, pass objects/arrays using `.prop`. Use the documented event name; when Vue 2 template compilation cannot preserve a camelCase custom-event name, attach a native `addEventListener`, read `event.detail`, and remove the listener in `beforeDestroy`.
- Avoid `v-html`. When unavoidable, sanitize trusted-format input before it reaches the template.

## 5. Side effects and lifecycle

- Start SDK/network work in explicit methods or lifecycle hooks, not computed properties or render.
- Use `immediate: true` when a watcher must process the initial value.
- Avoid `deep: true` watchers over large records. Watch a focused key or replace the object.
- Do not use a watcher only to copy a prop or recompute derived state.
- Remove global listeners, SDK subscriptions, observers, and timers in `beforeDestroy`.
- With `<keep-alive>`, account for `activated` and `deactivated`; `beforeDestroy` may not run during every navigation.
- Prevent a late async response from mutating a destroyed or newly re-contextualized component.

## 6. Clean-code review checklist

- Component data is isolated and declared.
- Vue 2 mutation caveats are respected.
- Computed properties are pure and watchers are justified.
- Props are not mutated directly or through nested references.
- List keys preserve component identity.
- Template logic stays readable.
- Package imports or UMD/global load order match the pinned `@facilio/design-system` version.
- No Vue 3 wrapper or React Native mobile DSM package is imported.
- Raw new-DSM custom elements are used only when required and follow Vue 2 integration conventions.
- Lifecycle cleanup is complete.
