import ShoppingListButton from "./ShoppingListButton.jsx";
import { toLines, plural } from "./recipeText.js";
import "./RecipeCard.css";

// Compact recipe summary for the grid. Every card is the same size; the full
// recipe and its photos open in RecipeDetail
const RecipeCard = ({
  recipe,
  onOpen,
  inShoppingList,
  isShoppingPending,
  onToggleShoppingList,
}) => {
  const photoUrls = recipe.photoUrls ?? [];
  const ingredientCount = toLines(recipe.ingredients).length;
  const stepCount = toLines(recipe.instructions).length;

  const details = [plural(ingredientCount, "ingredient"), plural(stepCount, "step")];
  if (photoUrls.length > 0) details.push(plural(photoUrls.length, "photo"));

  // The cover, the name and the Open button all open the full recipe
  const open = () => onOpen(recipe.id);

  return (
    <article className="recipe-card">
      {/* Mouse shortcut only; the name and Open button are the keyboard targets */}
      <button
        type="button"
        className="recipe-card-cover"
        onClick={open}
        tabIndex={-1}
        aria-hidden="true"
      >
        {photoUrls.length > 0 ? (
          <>
            {/* Blurred copy fills the box; the real photo sits on top, uncropped */}
            <span
              className="recipe-card-cover-fill"
              style={{ backgroundImage: `url("${photoUrls[0]}")` }}
            />
            <img src={photoUrls[0]} alt="" loading="lazy" />
          </>
        ) : (
          <span className="recipe-card-cover-placeholder">🍽</span>
        )}
      </button>

      <div className="recipe-card-body">
        <h3>
          <button type="button" className="recipe-card-name" onClick={open}>
            {recipe.name}
          </button>
        </h3>

        {recipe.category && <span className="recipe-tag">{recipe.category}</span>}

        {recipe.description && <p className="recipe-card-description">{recipe.description}</p>}

        <p className="recipe-card-info">{details.join(" · ")}</p>

        <div className="recipe-card-actions">
          <button
            type="button"
            id={`open-recipe-${recipe.id}`}
            className="recipe-card-open"
            onClick={open}
          >
            Open
          </button>
          <ShoppingListButton
            recipe={recipe}
            inShoppingList={inShoppingList}
            isPending={isShoppingPending}
            onToggle={onToggleShoppingList}
          />
        </div>
      </div>
    </article>
  );
};

export default RecipeCard;
