import { useEffect, useMemo, useRef, useState } from "react";
import {
  getAllRecipes,
  getRecipesByCategory,
  deleteRecipe,
} from "../../Services/Recipes.js";
import { getAllCategories } from "../../Services/Categories.js";
import {
  getShoppingListItems,
  addRecipeToShoppingList,
  removeRecipeFromShoppingList,
} from "../../Services/ShoppingList.js";
import RecipeList from "./RecipeList.jsx";
import { plural } from "./recipeText.js";
import "./RecipeDisplay.css";

// "Recipes" page: loads the recipes, handles search, category filter, delete
// and the shopping list, and passes them down to RecipeList.
const RecipeDisplay = () => {
  // Recipes, categories, and the search/filter controls
  const [recipes, setRecipes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const [shoppingRecipeIds, setShoppingRecipeIds] = useState(() => new Set());
  const [pendingRecipeIds, setPendingRecipeIds] = useState(() => new Set());
  const [shoppingError, setShoppingError] = useState("");

  // False once the page is gone, so slow requests (the AI call can take a few
  // seconds) don't update state after the user navigates away
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true; // StrictMode runs effects twice, so set it again here
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Load which recipes are already on the shopping list
  useEffect(() => {
    let ignore = false; // set to true on unmount so we skip the state update

    const loadShoppingList = async () => {
      try {
        const items = await getShoppingListItems();
        if (!ignore) {
          setShoppingRecipeIds(new Set(items.map((item) => item.recipeId)));
        }
      } catch (error) {
        console.error("Error loading shopping list:", error);
        if (!ignore) {
          setShoppingError("Unable to load your shopping list.");
        }
      }
    };

    loadShoppingList();
    return () => {
      ignore = true;
    };
  }, []);

  // Load categories when the component mounts
  useEffect(() => {
    let ignore = false;

    const loadCategories = async () => {
      try {
        const data = await getAllCategories();

        if (!ignore) {
          setCategories(Array.isArray(data) ? data : []);
        }
      } catch (error) {
        console.error("Error loading categories:", error);
        if (!ignore) {
          setCategories([]);
        }
      }
    };

    loadCategories();
    return () => {
      ignore = true;
    };
  }, []);

  // Load recipes when the component mounts and whenever the selected category changes
  useEffect(() => {
    let ignore = false;

    const loadRecipes = async () => {
      setIsLoaded(false);
      setError("");

      try {
        const data =
          selectedCategory === "all"
            ? await getAllRecipes()
            : await getRecipesByCategory(selectedCategory);

        if (ignore) return;

        if (Array.isArray(data)) {
          setRecipes(data);
        } else {
          console.error(
            "Expected an array of recipes, but received:",
            data
          );

          setRecipes([]);
          setError("The recipe data was returned in an unexpected format.");
        }
      } catch (error) {
        console.error("Error loading recipes:", error);
        if (ignore) return;
        setRecipes([]);
        setError("Unable to load recipes. Please try again.");
      } finally {
        if (!ignore) {
          setIsLoaded(true);
        }
      }
    };

    loadRecipes();
    return () => {
      ignore = true;
    };
  }, [selectedCategory]);

  // Delete a recipe, remove it from the displayed list, and delete its shopping list items
  const handleDelete = async (id) => {
    try {
      await deleteRecipe(id);
    } catch (error) {
      console.error("Error deleting recipe:", error);
      if (isMountedRef.current) {
        setError("Unable to delete the recipe. Please try again.");
      }
      return; // recipe wasn't deleted, so keep its shopping list items too
    }

    if (isMountedRef.current) {
      setRecipes((current) =>
        current.filter((recipe) => recipe.id !== id)
      );
    }

    // Always clean up, even if shoppingRecipeIds failed to load, so no items
    // are left pointing at a deleted recipe (finds nothing if it wasn't on the list)
    try {
      await removeRecipeFromShoppingList(id);
      if (!isMountedRef.current) return;
      setShoppingRecipeIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    } catch (error) {
      console.error("Error removing deleted recipe from shopping list:", error);
      if (isMountedRef.current) {
        setShoppingError(
          "The recipe was deleted, but its items couldn't be removed from your shopping list."
        );
      }
    }
  };

  const handleToggleShoppingList = async (recipe) => {
    const isOnList = shoppingRecipeIds.has(recipe.id);

    // Copy the Set before changing it: React only re-renders for a new object
    setPendingRecipeIds((current) => new Set(current).add(recipe.id));
    setShoppingError("");

    try {
      if (isOnList) {
        await removeRecipeFromShoppingList(recipe.id);
      } else {
        await addRecipeToShoppingList(recipe);
      }
      if (!isMountedRef.current) return;

      setShoppingRecipeIds((current) => {
        const next = new Set(current);
        if (isOnList) {
          next.delete(recipe.id);
        } else {
          next.add(recipe.id);
        }
        return next;
      });
    } catch (error) {
      console.error("Error updating shopping list:", error);
      if (!isMountedRef.current) return;
      // Cloud Code errors carry a message meant for the user
      setShoppingError(
        `Couldn't update the shopping list for "${recipe.name}". ${error.message || "Please try again."}`
      );
    } finally {
      if (isMountedRef.current) {
        setPendingRecipeIds((current) => {
          const next = new Set(current);
          next.delete(recipe.id);
          return next;
        });
      }
    }
  };

  // Recipes matching the search, sorted A-Z by name (a copy; state isn't changed)
  const searchTerm = search.trim();
  const visibleRecipes = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return recipes
      .filter((recipe) => !term || (recipe.name ?? "").toLowerCase().includes(term))
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", undefined, { sensitivity: "base" }));
  }, [recipes, searchTerm]);

  const countText = searchTerm
    ? `${visibleRecipes.length} of ${plural(recipes.length, "recipe")}`
    : plural(recipes.length, "recipe");

  return (
    <div className="recipe-display">
      <h1>Recipes</h1>

      <div className="recipe-toolbar">
        <div className="form-row">
          <label htmlFor="recipe-search">Search:</label>
          <input
            id="recipe-search"
            type="search"
            placeholder="Search recipes"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </div>

        {/* Filter by category */}
        <div className="form-row">
          <label htmlFor="category-filter">
            Filter by category:
          </label>

          <select
            id="category-filter"
            value={selectedCategory}
            onChange={(event) =>
              setSelectedCategory(event.currentTarget.value)
            }
          >
            <option value="all">All</option>

            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <p className="recipe-count" aria-live="polite">
          {isLoaded && !error ? countText : ""}
        </p>
      </div>

      {!isLoaded && <p>Loading recipes...</p>}
      {isLoaded && error && <p role="alert">{error}</p>}
      {shoppingError && <p role="alert">{shoppingError}</p>}
      {isLoaded && !error && (
          <RecipeList
            recipes={visibleRecipes}
            searchTerm={searchTerm}
            onDelete={handleDelete}
            shoppingRecipeIds={shoppingRecipeIds}
            pendingRecipeIds={pendingRecipeIds}
            onToggleShoppingList={handleToggleShoppingList}
          />
      )}
    </div>
  );
};

export default RecipeDisplay;
