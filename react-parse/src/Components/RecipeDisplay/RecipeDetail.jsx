import { useEffect, useRef, useState } from "react";
import ShoppingListButton from "./ShoppingListButton.jsx";
import { toLines } from "./recipeText.js";
import "./RecipeDetail.css";

// The whole recipe in a pop-up window over the grid
const RecipeDetail = ({
  recipe,
  onClose,
  onDelete,
  inShoppingList,
  isShoppingPending,
  onToggleShoppingList,
}) => {
  const dialogRef = useRef(null);
  const [tab, setTab] = useState("recipe");
  const [page, setPage] = useState(0);
  // True after the first Delete click: the footer then asks "Yes, delete" / Cancel
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const photoUrls = recipe.photoUrls ?? [];
  const hasPhotos = photoUrls.length > 0;
  // Which photo the Photos tab shows (kept in range if there are fewer photos)
  const currentPage = Math.min(page, photoUrls.length - 1);
  const ingredientLines = toLines(recipe.ingredients);
  const instructionLines = toLines(recipe.instructions);

  // Open as a modal
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog?.open) dialog.close();
    };
  }, []);

  // The Photos tab only exists when the recipe has photos
  const tabs = hasPhotos ? ["recipe", "photos"] : ["recipe"];

  // Left/right arrows move between the tabs
  const handleTabKeys = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = (tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[next]);
    document.getElementById(`recipe-tab-${tabs[next]}`)?.focus();
  };

  // Left/right arrows change the page on the Photos tab
  const handleDialogKeys = (event) => {
    if (tab !== "photos" || event.target.closest?.('[role="tablist"]')) return;
    if (event.key === "ArrowLeft" && currentPage > 0) setPage(currentPage - 1);
    if (event.key === "ArrowRight" && currentPage < photoUrls.length - 1) setPage(currentPage + 1);
  };

  return (
    <dialog
      ref={dialogRef}
      className="recipe-detail"
      aria-labelledby="recipe-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose(); // click on the backdrop
      }}
      onKeyDown={handleDialogKeys}
    >
      <div className="recipe-detail-inner">
        <header className="recipe-detail-header">
          <div className="recipe-detail-heading">
            <h2 id="recipe-detail-title">{recipe.name}</h2>
            {recipe.category && <span className="recipe-tag">{recipe.category}</span>}
          </div>
          <button
            type="button"
            className="recipe-detail-close"
            onClick={onClose}
            aria-label="Close recipe"
          >
            ✕
          </button>

          {hasPhotos && (
            <div className="recipe-detail-tabs" role="tablist" aria-label="Recipe view">
              <button
                type="button"
                role="tab"
                id="recipe-tab-recipe"
                aria-selected={tab === "recipe"}
                aria-controls="recipe-panel-recipe"
                tabIndex={tab === "recipe" ? 0 : -1}
                onClick={() => setTab("recipe")}
                onKeyDown={handleTabKeys}
              >
                Recipe
              </button>
              <button
                type="button"
                role="tab"
                id="recipe-tab-photos"
                aria-selected={tab === "photos"}
                aria-controls="recipe-panel-photos"
                tabIndex={tab === "photos" ? 0 : -1}
                onClick={() => setTab("photos")}
                onKeyDown={handleTabKeys}
              >
                Photos ({photoUrls.length})
              </button>
            </div>
          )}
        </header>

        <div className="recipe-detail-content">
          {tab === "recipe" ? (
            <section
              id="recipe-panel-recipe"
              role={hasPhotos ? "tabpanel" : undefined}
              aria-labelledby={hasPhotos ? "recipe-tab-recipe" : undefined}
            >
              {recipe.description && <p className="recipe-detail-description">{recipe.description}</p>}

              <h3>Ingredients</h3>
              {ingredientLines.length > 0 ? (
                <ul className="recipe-detail-ingredients">
                  {ingredientLines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="recipe-detail-empty">No ingredients added.</p>
              )}

              <h3>Instructions</h3>
              {instructionLines.length > 0 ? (
                // Steps are saved with their own "1." numbers, so no list markers
                <ul className="recipe-detail-steps">
                  {instructionLines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="recipe-detail-empty">No instructions added.</p>
              )}
            </section>
          ) : (
            <section
              id="recipe-panel-photos"
              role="tabpanel"
              aria-labelledby="recipe-tab-photos"
              className="recipe-detail-photos"
            >
              <img
                src={photoUrls[currentPage]}
                alt={
                  photoUrls.length > 1
                    ? `Page ${currentPage + 1} of the ${recipe.name} recipe`
                    : `Photo of the ${recipe.name} recipe`
                }
              />
              <div className="recipe-detail-pager">
                {photoUrls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPage(currentPage - 1)}
                    disabled={currentPage === 0}
                  >
                    ← Previous
                  </button>
                )}
                <span aria-live="polite">
                  {photoUrls.length > 1 && `Page ${currentPage + 1} of ${photoUrls.length} · `}
                  <a href={photoUrls[currentPage]} target="_blank" rel="noreferrer">
                    Open full size
                  </a>
                </span>
                {photoUrls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPage(currentPage + 1)}
                    disabled={currentPage === photoUrls.length - 1}
                  >
                    Next →
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        <footer className="recipe-detail-footer">
          {confirmingDelete ? (
            <div className="recipe-detail-confirm" role="group" aria-label="Confirm delete">
              <span>Delete this recipe?</span>
              <button type="button" className="recipe-detail-delete" onClick={() => onDelete(recipe.id)}>
                Yes, delete
              </button>
              <button
                type="button"
                className="recipe-detail-secondary"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <ShoppingListButton
                recipe={recipe}
                inShoppingList={inShoppingList}
                isPending={isShoppingPending}
                onToggle={onToggleShoppingList}
              />
              <button
                type="button"
                className="recipe-detail-secondary"
                onClick={() => setConfirmingDelete(true)}
              >
                Delete
              </button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
};

export default RecipeDetail;
