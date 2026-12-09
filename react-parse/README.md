# RecipeMe

React web app for collecting and organizing recipes. Recipes can be typed in or scanned from photos, and their ingredients can be turned into a shopping list.

## Partners

- **Lucia Raciti** - Student A (Backend)
- **Emmalyn Holmquist** - Student B (Frontend)

## Features

### Accounts
- Create an account, log in, and log out (Back4App users)
- Only logged-in users can reach the app pages, and each user only sees their own recipes and shopping list

### Add Recipe page
- Add a recipe with name, description, category, ingredients (one per line), and instructions
- Scan a recipe from photos: add up to 5 photos (one per page) by choosing files or pasting a screenshot (Ctrl+V / ⌘V), rotate them if they're sideways, and reorder or remove pages
- Claude reads the photos and fills in the form one field at a time; filled-in fields stay highlighted until edited, with the photos shown beside the form for checking
- Tips when a photo can't be read (blurry, cut off, too dark, glare, too small, hard-to-read handwriting, not a recipe), with options to try again or replace a page
- Photos are saved with the recipe; confetti and a "Recipe saved!" card after saving

### Recipes page
- Grid of recipe cards with a cover photo, category, short description, and ingredient/step counts
- Search by name, filter by category, sorted A–Z
- Open a recipe to see the full recipe and its original photos
- Delete a recipe (asks for confirmation)
- Add a recipe's ingredients to the shopping list, or remove them

### Shopping List page
- Combines ingredients from all added recipes and adds up amounts with the same unit
- Shows which recipes each item is for
- Type in your own items, like "2 cups milk, paper towels"
- Remove single items or a whole recipe
- Download the list as a PDF

## Project structure

```
react-parse/            React app
  src/Components/       Pages and components (Main = Add Recipe page, RecipeDisplay, ShoppingList, PhotoUpload, Auth, ...)
  src/Services/         Back4App calls (Recipes, Categories, Users, RecipePhoto, ShoppingList)
  cypress/component/    Cypress component and integration tests
back4app-cloud/cloud/   Cloud Code deployed to Back4App
  main.js               extractRecipe (reads recipe photos with Claude)
  shoppingList.js       parseIngredients (turns ingredient text into shopping list items)
```

## Running the app

From the `react-parse` folder:

```bash
npm install
npm run dev        # start the app at http://localhost:5173
npm run build      # production build
npm run lint       # ESLint
npm test           # run the Cypress component tests
npm run cy:open    # open Cypress to watch the tests
npm run cy:demo    # open Cypress in slowed-down demo mode
```

The tests stub every network request, so they don't use Back4App data or AI credits.
