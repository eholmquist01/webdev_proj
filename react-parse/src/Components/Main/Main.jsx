import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { createRecipe } from "../../Services/Recipes.js";
import { getAllCategories } from "../../Services/Categories.js";
import { extractRecipeFromPhotos, photoSrc } from "../../Services/RecipePhoto.js";
import "./Main.css";
import PhotoUpload from "../PhotoUpload/PhotoUpload.jsx";

// Time between fields (and lines) while a scanned recipe fills in
const FILL_STEP_MS = 150;
// Confetti colours
const SITE_COLORS = ["#2e6f9e", "#ff6f9c", "#ffd93d"];

// True when the user has asked their system for less animation
const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// "Add Recipe" page (/main): scan recipe photos with AI or manually type
const Main = () => {
  // Categories for the dropdown, and the form fields
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [instructions, setInstructions] = useState("");

  // Recipe photos ([{ id, file, rotation, base64, mediaType }], one per page), saved along with the recipe
  const [photos, setPhotos] = useState([]);
  const [reviewPage, setReviewPage] = useState(0);
  const [isReviewing, setIsReviewing] = useState(false);
  // Fields filled in from the photo that the user hasn't edited yet
  const [aiFields, setAiFields] = useState(() => new Set());

  // Scanning and filling in the scanned recipe
  const [isScanning, setIsScanning] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  // The field that just got filled; n changes on every fill so the flash restarts
  const [flash, setFlash] = useState({ key: null, n: 0 });
  const fillTimers = useRef([]);
  const fillTarget = useRef(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [savedName, setSavedName] = useState(null);
  // Wraps the form (or the success card); scrolled to by "Scan another recipe"
  const formAreaRef = useRef(null);

  // Load categories when the component mounts
  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await getAllCategories();
        setCategories(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Error loading categories:", err);
        setError("Unable to load categories.");
      }
    };

    loadCategories();
  }, []);

  // Stop any fill still running when the page is left
  useEffect(() => {
    const timers = fillTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  // Setter for each form field, by key, so the fill code can loop over fields
  const setters = {
    name: setName,
    description: setDescription,
    category: setCategoryId,
    ingredients: setIngredients,
    instructions: setInstructions,
  };

  const clearFillTimers = () => {
    fillTimers.current.forEach(clearTimeout);
    fillTimers.current.length = 0;
  };

  // Stop filling and leave the fields as they are
  const cancelFill = () => {
    clearFillTimers();
    fillTarget.current = null;
    setIsFilling(false);
  };

  // Highlight a field as AI-filled and flash it
  const markFilled = (key) => {
    setAiFields((current) => (current.has(key) ? current : new Set(current).add(key)));
    setFlash((current) => ({ key, n: current.n + 1 }));
  };

  // Put the scanned recipe into the form: one field (or line) every FILL_STEP_MS,
  // or all at once when reduced motion is on.
  const startFill = (recipe) => {
    cancelFill();

    const ingredientLines = recipe.ingredients || [];
    const instructionLines = (recipe.instructions || []).map((step, i) => `${i + 1}. ${step}`);
    const target = {
      name: recipe.name || "",
      description: recipe.description || "",
      category: recipe.categoryId || "",
      ingredients: ingredientLines.join("\n"),
      instructions: instructionLines.join("\n"),
    };

    setError("");
    setIsReviewing(true);
    setFlash({ key: null, n: 0 });
    // Start from an empty form. If the scan couldn't match a category, keep the
    // one the user may already have picked instead of clearing it.
    setName("");
    setDescription("");
    if (target.category) setCategoryId("");
    setIngredients("");
    setInstructions("");
    setAiFields(new Set());

    const filledKeys = Object.keys(target).filter((key) => target[key]);

    if (prefersReducedMotion()) {
      filledKeys.forEach((key) => setters[key](target[key]));
      setAiFields(new Set(filledKeys));
      return;
    }

    // One step per field, and one per ingredient or instruction line
    const steps = [];
    ["name", "description", "category"].forEach((key) => {
      if (target[key]) steps.push({ key, value: target[key] });
    });
    ingredientLines.forEach((_, i) => {
      steps.push({ key: "ingredients", value: ingredientLines.slice(0, i + 1).join("\n") });
    });
    instructionLines.forEach((_, i) => {
      steps.push({ key: "instructions", value: instructionLines.slice(0, i + 1).join("\n") });
    });
    if (steps.length === 0) return;

    // Remember the end result so the fill can be finished instantly if the user types
    fillTarget.current = target;
    setIsFilling(true);

    // Schedule every step up front; the last one marks the fill as done
    steps.forEach((step, i) => {
      const timer = setTimeout(() => {
        setters[step.key](step.value);
        markFilled(step.key);
        if (i === steps.length - 1) {
          fillTimers.current.length = 0;
          fillTarget.current = null;
          setIsFilling(false);
        }
      }, i * FILL_STEP_MS);
      fillTimers.current.push(timer);
    });
  };

  // The user typed in a field while it was filling: finish every other field
  // instantly and never touch the one they typed in
  const finishFillExcept = (editedKey) => {
    const target = fillTarget.current;
    if (!target) return;
    clearFillTimers();
    fillTarget.current = null;

    const filled = Object.keys(target).filter((key) => key !== editedKey && target[key]);
    filled.forEach((key) => setters[key](target[key]));
    setAiFields((current) => {
      const next = new Set(current);
      filled.forEach((key) => next.add(key));
      next.delete(editedKey);
      return next;
    });
    setFlash((current) => ({ key: null, n: current.n }));
    setIsFilling(false);
  };

  // Called by PhotoUpload's Submit / Try again; returns the cloud result so
  const handleScan = async (scanPhotos) => {
    cancelFill();
    setError("");
    setIsScanning(true);
    try {
      const result = await extractRecipeFromPhotos(scanPhotos);
      if (result.ok) startFill(result.recipe);
      return result;
    } finally {
      setIsScanning(false);
    }
  };

  // New photos (or none) mean the old highlights no longer apply
  const handlePhotosChange = (nextPhotos) => {
    cancelFill();
    setPhotos(nextPhotos);
    setReviewPage(0);
    setIsReviewing(false);
    setAiFields(new Set());
  };

  // The user edited a field: remove its highlight, and stop the fill from
  // overwriting what they typed
  const handleFieldEdit = (key, value) => {
    setters[key](value);
    finishFillExcept(key);
    setAiFields((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  };

  // Highlight + flash classes for a field
  const fieldClass = (key) => {
    const classes = [];
    if (aiFields.has(key)) classes.push("ai-filled");
    // Two identical animations, swapped on every fill, so the flash restarts
    if (flash.key === key) classes.push(flash.n % 2 ? "fill-flash-a" : "fill-flash-b");
    return classes.join(" ") || undefined;
  };

  // The big photo beside the form; currentPage stays in range if pages were removed
  const showPhotos = isReviewing && photos.length > 0;
  const currentPage = Math.min(reviewPage, photos.length - 1);

  // Confetti when a recipe is saved (skipped when reduced motion is on)
  const celebrate = () => {
    if (prefersReducedMotion()) return;
    confetti({
      particleCount: 120,
      spread: 80,
      origin: { y: 0.6 },
      colors: SITE_COLORS,
      disableForReducedMotion: true,
    });
  };

  // Create a recipe; on success clear the form, celebrate and show the success card
  const enterSubmit = async (event) => {
    event.preventDefault();

    setError("");

    // Validate required fields
    if (!name.trim()) {
      setError("Please enter a recipe name.");
      return;
    }

    if (!categoryId) {
      setError("Please select a category.");
      return;
    }

    try {
      setIsSubmitting(true);

      await createRecipe(
        name.trim(),
        description,
        categoryId,
        ingredients,
        instructions,
        photos
      );

      // Clear the form only if creation succeeds
      setSavedName(name.trim());
      setName("");
      setDescription("");
      setCategoryId("");
      setIngredients("");
      setInstructions("");
      handlePhotosChange([]);
      celebrate();
    } catch (err) {
      console.error("Error creating recipe:", err);
      setError(
        err?.message || "Unable to add recipe. Check the console for details."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // "Scan another recipe": back to an empty form at the top
  const scanAnother = () => {
    setName("");
    setDescription("");
    setCategoryId("");
    setIngredients("");
    setInstructions("");
    handlePhotosChange([]);
    setError("");
    setSavedName(null);

    const area = formAreaRef.current;
    if (area) {
      area.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      area.focus({ preventScroll: true });
    }
  };

  return (
    <div className={isReviewing ? "main-page main-page--wide" : "main-page"}>
      <h1>RecipeMe - a resource for collecting and organizing recipes!</h1>
      <p>Add your recipe below:</p>

      <div ref={formAreaRef} className="main-form-area" tabIndex={-1}>
        {savedName !== null ? (
          <div className="main-success-card" role="status">
            <h2>Recipe saved!</h2>
            <p className="main-success-name">{savedName}</p>
            <button type="button" onClick={scanAnother}>
              Scan another recipe
            </button>
          </div>
        ) : (
          <>
            <PhotoUpload
              photos={photos}
              onPhotosChange={handlePhotosChange}
              onScan={handleScan}
              isScanning={isScanning}
              reviewing={isReviewing}
            />

            <div className={showPhotos ? "main-review" : undefined}>
              {showPhotos && (
                <aside className="main-review-photo">
                  <img
                    src={photoSrc(photos[currentPage])}
                    alt={`Page ${currentPage + 1} of your recipe photos`}
                  />

                  {/* Switch between pages when there is more than one */}
                  {photos.length > 1 && (
                    <div className="main-review-pages" role="group" aria-label="Recipe pages">
                      {photos.map((photo, i) => (
                        <button
                          key={photo.id}
                          type="button"
                          className={i === currentPage ? "is-current" : undefined}
                          aria-pressed={i === currentPage}
                          onClick={() => setReviewPage(i)}
                        >
                          <img src={photoSrc(photo)} alt="" />
                          <span>Page {i + 1}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </aside>
              )}

              <form onSubmit={enterSubmit}>
                {aiFields.size > 0 && (
                  <p className="ai-legend">
                    <span className="ai-legend-swatch" aria-hidden="true" />
                    Highlighted fields were filled in from your photo. Check them against the picture.
                  </p>
                )}

                <div className="form-row">
                  <label htmlFor="recipe-name">Recipe Name:</label>
                  <input
                    type="text"
                    id="recipe-name"
                    name="name"
                    className={fieldClass("name")}
                    value={name}
                    onChange={(event) => handleFieldEdit("name", event.currentTarget.value)}
                    required
                  />
                </div>

                <div className="form-row">
                  <label htmlFor="recipe-description">
                    Recipe Description:
                  </label>
                  <input
                    type="text"
                    id="recipe-description"
                    name="description"
                    className={fieldClass("description")}
                    value={description}
                    onChange={(event) =>
                      handleFieldEdit("description", event.currentTarget.value)
                    }
                  />
                </div>

                <div className="form-row">
                  <label htmlFor="recipe-category">Category:</label>
                  <select
                    id="recipe-category"
                    name="category"
                    className={fieldClass("category")}
                    value={categoryId}
                    onChange={(event) => handleFieldEdit("category", event.currentTarget.value)}
                    required
                  >
                    <option value="">Select a category</option>

                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-row">
                  <label htmlFor="ingredients">Ingredients:</label>
                  <textarea
                    id="ingredients"
                    name="ingredients"
                    rows={5}
                    className={fieldClass("ingredients")}
                    value={ingredients}
                    onChange={(event) =>
                      handleFieldEdit("ingredients", event.currentTarget.value)
                    }
                  />
                </div>

                <div className="form-row">
                  <label htmlFor="instructions">Instructions:</label>
                  <textarea
                    id="instructions"
                    name="instructions"
                    rows={5}
                    className={fieldClass("instructions")}
                    value={instructions}
                    onChange={(event) =>
                      handleFieldEdit("instructions", event.currentTarget.value)
                    }
                  />
                </div>

                {error && <p role="alert">{error}</p>}

                <button type="submit" disabled={isSubmitting || isScanning || isFilling}>
                  {isSubmitting
                    ? "Adding Recipe..."
                    : isFilling
                      ? "Filling in your recipe..."
                      : "Add Recipe"}
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Main;
