# Plain HTML and DSM Custom-Element Standards

## Contents

1. Bootstrap
2. Properties and attributes
3. Events and controlled values
4. Lifecycle and structure
5. Clean-code review checklist

## 1. Bootstrap

- Use the currently documented DSM core CSS and ESM loader URLs; public documentation examples may contain placeholders. Current pinned CDN assets:

```html
<link rel="stylesheet" href="https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.css" />
<script type="module" src="https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.esm.js"></script>
```
- Load each asset once.
- Keep application code behind module execution or the correct document-ready point.
- Do not use bare imports without an import map.
- Wait for `customElements.whenDefined('f-component')` before the first imperative public method call.

## 2. Properties and attributes

HTML attributes serialize text. Use them for documented string/number/boolean values. Assign objects, arrays, functions, and complex data through JavaScript properties:

```js
const table = document.querySelector('f-table')
table.columns = columns
table.records = records
```

Do not use JSON-in-attribute workarounds unless the component explicitly documents that format.

## 3. Events and controlled values

- Register documented custom event names with `addEventListener`.
- Read the typed payload from `event.detail`.
- Keep a named handler so it can be removed.
- For controlled components, update application state and write the next value back to the element.
- Avoid listening to undocumented shadow-internal native events.

```js
function handleInputChange(event) {
  state.query = event.detail.value
  input.value = state.query
}

input.addEventListener('inputChange', handleInputChange)
```

## 4. Lifecycle and structure

- Use ES modules or one explicit application namespace rather than many globals.
- Separate SDK/data boundaries, pure transformations, and DOM rendering into focused functions.
- Render with DOM APIs or safe text properties. Do not build untrusted markup strings.
- Use event delegation for large repeated lists where it keeps ownership clear.
- Remove listeners, subscriptions, observers, and timers in one teardown function.
- Do not query or mutate DSM shadow-root internals.
- Use documented slots and CSS tokens for composition and theming.

## 5. Clean-code review checklist

- Browser syntax is executable without an unstated compiler.
- Module/import-map and script order are correct.
- Complex values use properties, not stringified attributes.
- Custom events use the documented name and `event.detail`.
- Controlled values remain synchronized.
- Imperative methods wait for definition.
- DOM updates use safe APIs.
- Setup and teardown are symmetrical.
