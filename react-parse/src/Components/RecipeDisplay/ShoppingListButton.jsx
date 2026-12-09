// Add/remove a recipe's ingredients on the shopping list.
const ShoppingListButton = ({ recipe, inShoppingList, isPending, onToggle }) => (
  <button
    type="button"
    className="recipe-shopping-button"
    aria-pressed={inShoppingList}
    disabled={isPending}
    onClick={() => onToggle(recipe)}
  >
    {isPending
      ? inShoppingList
        ? "Removing..."
        : "Adding..."
      : inShoppingList
        ? "Remove from shopping list"
        : "Add to shopping list"}
  </button>
);

export default ShoppingListButton;
