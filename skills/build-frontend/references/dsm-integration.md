# Facilio DSM Integration Standards

## Contents

1. Source hierarchy
2. Select one integration
3. Shared DSM rules
4. Vue 2 and native DSM boundary
5. Stencil custom elements
6. Vue 3 wrapper
7. React wrapper

## 1. Source hierarchy

Use the current public Facilio material:

- Full LLM corpus: `https://facilio.bitbucket.io/web-dsm/llms-full.txt`
- Connected Apps: `https://facilio.bitbucket.io/web-dsm/docs/integrations/connected-apps/`
- React: `https://facilio.bitbucket.io/web-dsm/docs/integrations/react/`
- Vue: `https://facilio.bitbucket.io/web-dsm/docs/integrations/vue/`

The public examples may use placeholders for CDN assets. Confirm the supported published path instead of inventing one.

Current pinned DSM core CDN assets for the Stencil core, used by React, Vue 3, and plain HTML integrations:

- ESM loader: `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.esm.js`
- Core CSS: `https://cdnjs.facilio.com/dsm/1.7.27/core/dsm-core.css`

## 2. Select one integration

| App shape | Correct integration |
| --- | --- |
| Existing or constrained Vue 2 Connected App | `@facilio/design-system` through its npm/ESM or UMD build |
| Vue 2 requiring a component from the new Stencil web DSM | Deliberately integrate the raw custom element; never use the Vue 3 wrapper |
| Plain HTML | DSM core CSS plus custom-element ESM loader |
| Vue 3 | Generated Stencil `@facilio/vue-wrapper` or its documented browser ESM wrapper |
| React 19 | Generated Stencil `@facilio/dsm-react-wrapper` or its documented browser ESM wrapper |
| React Native host application | `@facilio/facilio-mobile-dsm`; outside browser Connected App code |

Do not load both a wrapper that registers custom elements and another independent DSM core loader unless the documentation for that exact integration requires it.

For greenfield Connected Apps with no binding framework constraint, recommend the React wrapper. It provides generated framework bindings over the Stencil component source of truth, typed props/callbacks, and less manual custom-element adaptation. Vue 2 remains an allowed compatibility choice for existing applications and material constraints; its framework choice is advisory, not a correctness finding.

## 3. Shared DSM rules

- Prefer DSM components and tokens over bespoke controls and hardcoded visual values.
- Use only documented public properties, events, slots, methods, and CSS custom properties.
- Never query or style inside DSM shadow roots.
- Preserve controlled-component semantics: the application owns the value and updates it from emitted change events.
- Read custom-event payloads from `event.detail` unless the wrapper documents a transformed framework event.
- Wait for a custom element to be defined before its first imperative method call.
- Keep component versions aligned with their wrapper version.
- Verify accessibility behavior rather than assuming a design-system control makes the containing flow accessible.

## 4. Vue 2 and native DSM boundary

The canonical Vue 2 DSM is the `facilio-design-system` repository on `V2/prod`, published as `@facilio/design-system`. It declares Vue 2 as a peer, exports Vue SFC components, and produces both ESM and UMD builds. For bundled apps, import the required public components from the package. For no-bundler apps, use the deployment's pinned UMD asset.

Example of a pinned UMD asset used by existing apps:

```html
<script src="https://cdnjs.facilio.com/design-system/2.5.90-cdn-33.0/umd/design-system.js"></script>
```

Load compatible Vue 2 before the UMD, then load application code. Review package or global exports against the exact pinned Vue 2 DSM version, not the Stencil wrappers.

Allow this profile when maintaining an existing Connected App or honoring a material Vue 2 constraint. Recommend React for future replacement or substantial greenfield expansion, but do not require migration unless the user requests it or the current integration causes a demonstrated failure.

There is no generated Vue 2 Stencil wrapper. Do not install or import `@facilio/vue-wrapper` in Vue 2 code. When `@facilio/design-system` cannot provide a required component, Vue 2 can consume that DSM core component as a raw standards-based custom element; treat this as a deliberate interoperability path and apply the rules in the next section.

Do not confuse the browser DSM with `@facilio/facilio-mobile-dsm`. The `facilio-mobile-dsm` repository publishes React Native components for the native host application and declares React/React Native peers. It is not a Vue 2 package and cannot be imported into an iframe or WebView document as its web component library. Native-shell changes involving that package are outside this skill's client-side Connected App scope.

## 5. Stencil custom elements

- In Vue 2, use this path only when a required new-DSM component justifies the extra integration surface.
- Load DSM core CSS and the ESM loader once.
- Pass serializable primitives through attributes.
- Assign objects and arrays through JavaScript properties.
- Use the documented camelCase event name with `addEventListener` and read `event.detail`.
- Remove manual listeners during teardown.
- Use `customElements.whenDefined('f-component')` before the first public method call.
- Theme with `data-theme` and DSM tokens.

## 6. Vue 3 wrapper

- Use the generated Stencil Vue wrapper; it targets Vue 3, not Vue 2.
- The wrapper and app must share the same Vue instance.
- Register the wrapper/plugin once before mount.
- Use Vue props and documented event bindings; do not use Vue 2 `.prop` workarounds with the Vue 3 wrapper.
- For browser ESM, ensure the import map resolves Vue and the wrapper consistently.
- For npm, import from public package entry points and load DSM core CSS once.

## 7. React wrapper

- Use the generated Stencil React wrapper for browser React Connected Apps.
- Treat React 19 as the greenfield baseline. The current npm wrapper peer range is React/ReactDOM `>=18 <20`; keep a supported existing React 18 app on its pinned contract unless migration is requested.
- The wrapper is generated from DSM core and auto-defines its custom elements. Use its exported components and generated event props instead of raw tags, manual refs, or `addEventListener` adapters.
- For the documented browser wrapper, load core CSS once but do not add a separate DSM core ESM loader; the browser wrapper contains the component definitions and Stencil runtime.
- Browser-only React without compilation must use executable JavaScript such as `React.createElement`; raw JSX does not run in a browser.
- For browser ESM, map `react`, `react-dom/client`, and `react/jsx-runtime` to one React 19 version.
- For npm, use public `@facilio/dsm-react-wrapper` and `@facilio/dsm-core` entry points and ensure one effective core stylesheet.
- Pass camelCase props, use the generated `onEventName` prop, read custom-event payloads from `event.detail`, and write controlled values back into application state.
