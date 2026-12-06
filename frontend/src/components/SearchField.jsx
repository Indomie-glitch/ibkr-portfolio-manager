import { SearchIcon } from './icons.jsx'

// The one search field (#377): a capsule of soft glass with a thin light edge and an inner highlight, the
// icon and placeholder in the secondary colour. Everything else passes straight to the <input>.
// `none` marks a search with no match; `inputRef` reaches the input.
function SearchField({ className = '', none = false, inputRef, ...input }) {
  return (
    <label className={`search-field ${none ? 'none' : ''} ${className}`}>
      <SearchIcon />
      <input type="search" ref={inputRef} {...input} />
    </label>
  )
}

export default SearchField
