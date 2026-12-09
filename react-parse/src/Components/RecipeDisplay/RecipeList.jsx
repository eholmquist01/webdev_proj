import { useState } from "react";
import { Link } from "react-router-dom";
import RecipeCard from "./RecipeCard.jsx";
import RecipeDetail from "./RecipeDetail.jsx";
import "./RecipeList.css";

// Grid of same-size recipe cards. Opening one shows the whole recipe in
// RecipeDetail, so the grid itself never changes size or order.
const RecipeList = ({
  recipes,
  searchTerm,
  onDelete,
  shoppingRecipeIds,
  pendingRecipeIds,
  onToggleShoppingList,
}) => {
  const [openRecipeId, setOpenRecipeId] = useState(null);
  const openRecipe = recipes.find((recipe) => recipe.id === openRecipeId) ?? null;

  // The open recipe was deleted or filtered out: forget it, so it doesn't pop
  // open again if it comes back into the list. Done during render (React allows
  // this) so the window never shows for a recipe that is no longer there.
  if (openRecipeId !== null && !openRecipe) {
    setOpenRecipeId(null);
  }

  // Close the window and put focus back on that card's Open button
  const closeRecipe = () => {
    const id = openRecipeId;
    setOpenRecipeId(null);
    requestAnimationFrame(() => document.getElementById(`open-recipe-${id}`)?.focus());
  };

  // Nothing to show: a different message for "no matches" vs "no recipes yet"
  if (recipes.length === 0) {
    return searchTerm ? (
      <p className="recipe-list-empty">No recipes match “{searchTerm}”.</p>
    ) : (
      <p className="recipe-list-empty">
        No recipes found - <Link to="/main">add one</Link>
      </p>
    );
  }

  // The card grid, plus the full-recipe window when one is open
  return (
    <>
      <div id="recipe-list">
        {recipes.map((recipe) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            onOpen={setOpenRecipeId}
            inShoppingList={shoppingRecipeIds.has(recipe.id)}
            isShoppingPending={pendingRecipeIds.has(recipe.id)}
            onToggleShoppingList={onToggleShoppingList}
          />
        ))}
      </div>

      {openRecipe && (
        <RecipeDetail
          key={openRecipe.id}
          recipe={openRecipe}
          onClose={closeRecipe}
          onDelete={onDelete}
          inShoppingList={shoppingRecipeIds.has(openRecipe.id)}
          isShoppingPending={pendingRecipeIds.has(openRecipe.id)}
          onToggleShoppingList={onToggleShoppingList}
        />
      )}
    </>
  );
};

export default RecipeList;
