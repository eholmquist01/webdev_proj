import { StrictMode } from "react";
import { MemoryRouter } from "react-router-dom";
import RecipeDisplay from "../../src/Components/RecipeDisplay/RecipeDisplay.jsx";
import ShoppingList from "../../src/Components/ShoppingList/ShoppingList.jsx";

// Integration tests for the shopping list feature.
//
// These mount the real components, which call the real Services/ShoppingList.js
// (and Recipes.js / Categories.js), which use the real Parse SDK. Only the
// network is fake: cy.intercept catches every request the SDK sends to the test
// server URL (set in cypress/support/component.js) and answers it from a small
// in-memory "database" below. Because that database keeps what gets saved,
// items added on the Recipes page really show up when the Shopping List page
// loads, the same way they would against Back4App.
//
// Nothing reaches Back4App or the Anthropic API: the parseIngredients Cloud Code
// function is answered from AI_REPLIES, so no API credits are used.

const USER_ID = "testUser1";
const SESSION_TOKEN = "r:test-session-token";

const userPointer = { __type: "Pointer", className: "_User", objectId: USER_ID };
const recipePointer = (id) => ({ __type: "Pointer", className: "Recipe", objectId: id });

const BREAKFAST = { objectId: "cat-breakfast", name: "Breakfast", description: "Morning food" };
const DESSERT = { objectId: "cat-dessert", name: "Dessert", description: "Sweet things" };

const PANCAKES = {
  objectId: "r-pancakes",
  name: "Pancakes",
  description: "Fluffy pancakes",
  category: BREAKFAST,
  ingredients: "2 cups flour\n2 eggs\n1 cup milk\n2 tbsp butter\nsalt to taste",
  instructions: "Mix and fry.",
};
const COOKIES = {
  objectId: "r-cookies",
  name: "Cookies",
  description: "Chewy cookies",
  category: DESSERT,
  ingredients: "1.5 cups flour, 1 egg, 1 cup butter, 1 cup sugar",
  instructions: "Mix and bake.",
};

// What the fake parseIngredients function returns for each text it's sent,
// in the same shape the real Cloud Code function returns
const AI_REPLIES = {
  [PANCAKES.ingredients]: [
    { name: "flour", quantity: 2, unit: "cup", originalText: "2 cups flour" },
    { name: "egg", quantity: 2, unit: null, originalText: "2 eggs" },
    { name: "milk", quantity: 1, unit: "cup", originalText: "1 cup milk" },
    { name: "butter", quantity: 2, unit: "tbsp", originalText: "2 tbsp butter" },
    { name: "salt", quantity: null, unit: null, originalText: "salt to taste" },
  ],
  [COOKIES.ingredients]: [
    { name: "flour", quantity: 1.5, unit: "cup", originalText: "1.5 cups flour" },
    { name: "egg", quantity: 1, unit: null, originalText: "1 egg" },
    { name: "butter", quantity: 1, unit: "cup", originalText: "1 cup butter" },
    { name: "sugar", quantity: 1, unit: "cup", originalText: "1 cup sugar" },
  ],
  "2 cups milk, paper towels": [
    { name: "milk", quantity: 2, unit: "cup", originalText: "2 cups milk" },
    { name: "paper towels", quantity: null, unit: null, originalText: "paper towels" },
  ],
};

// npm run cy:demo sets demoDelay (see cypress/support/component.js); 0 normally
const DEMO_AI_DELAY = (Number(Cypress.expose("demoDelay")) || 0) * 2;

// Ids never repeat across tests, because the Parse SDK caches object state by id
let idCounter = 0;
const newId = () => `item${++idCounter}`;

// ---- Fake Parse server -------------------------------------------------------

let db; // { recipes: [], items: [] }, reset before each test
let fake; // per-test switches: { aiError, aiDelay }
let unexpected; // requests the fake doesn't understand; must be empty after each test
let seen; // "METHOD path" of every request, in order

// A ShoppingListItem as the real server would store it (what the service saves)
const storedItem = (parsed, recipeId) => ({
  objectId: newId(),
  ...parsed,
  ...(recipeId ? { recipe: recipePointer(recipeId) } : {}),
  owner: userPointer,
  ACL: { [USER_ID]: { read: true, write: true } },
});

// Put a recipe's items straight into the database, as if added in an earlier visit
const seedRecipeItems = (recipe) => {
  db.items.push(...AI_REPLIES[recipe.ingredients].map((p) => storedItem(p, recipe.objectId)));
};

// Recipe as the server returns it with include("category")
const recipeJson = (r) => ({
  ...r,
  category: { __type: "Object", className: "Category", ...r.category },
  owner: userPointer,
});

// ShoppingListItem as the server returns it with include("recipe") and
// select(..., "recipe.name"): the recipe comes back with only its name,
// or as a bare pointer if the recipe was deleted
const itemJson = (item) => {
  if (!item.recipe) return item;
  const recipe = db.recipes.find((r) => r.objectId === item.recipe.objectId);
  return {
    ...item,
    recipe: recipe
      ? { __type: "Object", className: "Recipe", objectId: recipe.objectId, name: recipe.name }
      : item.recipe,
  };
};

const parseError = (code, error) => ({ statusCode: 400, body: { code, error } });

// Handles one request. The SDK sends everything as POST with the real method
// in body._method, and the session token in body._SessionToken.
const handleParseRequest = (req) => {
  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const method = body._method || "POST";
  const serverPath = new URL(window.Parse.serverURL).pathname; // "/parse"
  const path = new URL(req.url).pathname.slice(serverPath.length + 1); // e.g. "classes/Recipe"
  seen.push(`${method} ${path}`);
  const reject = (why) => {
    unexpected.push(`${method} ${path}: ${why}`);
    req.reply(parseError(101, `Fake server: ${why}`));
  };

  // Parse.User.become() in beforeEach
  if (method === "GET" && path === "users/me") {
    req.alias = "becomeUser";
    return req.reply({ objectId: USER_ID, username: "tester", sessionToken: SESSION_TOKEN });
  }

  // Every other request must come from the logged-in user
  if (body._SessionToken !== SESSION_TOKEN) {
    return reject("missing or wrong session token");
  }

  // Cloud Code: functions/parseIngredients
  if (path === "functions/parseIngredients") {
    req.alias = "parseIngredients";
    if (fake.aiError) {
      return req.reply(parseError(141, fake.aiError));
    }
    const items = AI_REPLIES[body.text];
    if (!items) return reject(`no AI reply set up for ${JSON.stringify(body.text)}`);
    // In demo mode the AI answers slowly, so the "Adding..." state is easy to see
    const delay = Math.max(fake.aiDelay, DEMO_AI_DELAY);
    return req.reply({ body: { result: items }, delay });
  }

  if (method === "GET" && path === "classes/Category") {
    req.alias = "findCategories";
    return req.reply({ results: [BREAKFAST, DESSERT] });
  }

  if (method === "GET" && path === "classes/Recipe") {
    req.alias = "findRecipes";
    const where = body.where || {};
    const results = db.recipes.filter(
      (r) =>
        (!where.objectId || r.objectId === where.objectId) &&
        (!where.category || r.category.objectId === where.category.objectId)
    );
    return req.reply({ results: results.map(recipeJson) });
  }

  if (method === "DELETE" && path.startsWith("classes/Recipe/")) {
    req.alias = "deleteRecipe";
    const id = path.split("/")[2];
    db.recipes = db.recipes.filter((r) => r.objectId !== id);
    return req.reply({ body: {} }); // {} alone would mean "no options", not an empty JSON body
  }

  if (method === "GET" && path === "classes/ShoppingListItem") {
    req.alias = "findItems";
    const where = body.where || {};
    // Services/ShoppingList.js must filter every read by owner
    if (where.owner?.objectId !== USER_ID) return reject("query isn't filtered by owner");
    // Logged separately so tests can tell "find one recipe's items" from loading the list
    if (where.recipe) seen.push("GET classes/ShoppingListItem (one recipe)");
    const results = db.items
      .filter((item) => !where.recipe || item.recipe?.objectId === where.recipe.objectId)
      .sort((a, b) => a.name.localeCompare(b.name)); // query.ascending("name"); stable for ties
    return req.reply({ results: results.map(itemJson) });
  }

  if (method === "DELETE" && path.startsWith("classes/ShoppingListItem/")) {
    req.alias = "deleteItem";
    const id = path.split("/")[2];
    db.items = db.items.filter((item) => item.objectId !== id);
    return req.reply({ body: {} }); // {} alone would mean "no options", not an empty JSON body
  }

  // Parse.Object.saveAll / destroyAll send one "batch" request
  if (path === "batch") {
    req.alias = "batch";
    const prefix = `${serverPath}/classes/ShoppingListItem`;
    const responses = [];
    for (const r of body.requests) {
      if (r.method === "POST" && r.path === prefix) {
        const item = { objectId: newId(), ...r.body };
        db.items.push(item);
        responses.push({ success: { objectId: item.objectId, createdAt: new Date().toISOString() } });
      } else if (r.method === "DELETE" && r.path.startsWith(`${prefix}/`)) {
        const id = r.path.slice(prefix.length + 1);
        db.items = db.items.filter((item) => item.objectId !== id);
        responses.push({ success: {} });
      } else {
        return reject(`unexpected batch request ${r.method} ${r.path}`);
      }
    }
    return req.reply(responses);
  }

  return reject("no fake handler for this request");
};

// ---- Helpers for finding things on the page -----------------------------------

// Mount a page the way the app does: StrictMode (effects run twice) and a router for <Link>
const mountPage = (page) =>
  cy.mount(
    <StrictMode>
      <MemoryRouter>{page}</MemoryRouter>
    </StrictMode>
  );

// A recipe card on the Recipes page, found by its heading
const recipeCard = (name) => cy.contains("article.recipe-card h3", name).closest("article");

// A row on the Shopping List page, found by its Remove button's aria-label
const listRow = (name) =>
  cy.get(`button[aria-label="Remove ${name} from shopping list"]`).closest(".shopping-list-item");

// Check a row is gone (listRow can't be used: its cy.get would fail first)
const noRow = (name) =>
  cy.get(`button[aria-label="Remove ${name} from shopping list"]`).should("not.exist");

const expectRow = (name, amount, recipes) => {
  listRow(name).within(() => {
    cy.get(".shopping-list-item-amount").should("have.text", amount);
    cy.get(".shopping-list-item-recipes").should("have.text", `For: ${recipes}`);
  });
};

const recipesOnList = () => cy.get('section[aria-label="Recipes on your list"]');

// ---- Tests -------------------------------------------------------------------

describe("Shopping list integration (components + service + Parse, network stubbed)", () => {
  beforeEach(() => {
    db = { recipes: [PANCAKES, COOKIES], items: [] };
    fake = { aiError: null, aiDelay: 0 };
    unexpected = [];
    seen = [];

    cy.intercept("POST", `${window.Parse.serverURL}/**`, handleParseRequest);

    // Log in through the real SDK (answered by the fake users/me), so
    // Parse.User.current() is set and every request carries the session token
    cy.then(() => window.Parse.User.become(SESSION_TOKEN));
  });

  afterEach(() => {
    cy.then(() => expect(unexpected, "requests the fake server rejected").to.deep.equal([]));
  });

  it("adds a recipe's ingredients from its card and shows them on the Shopping List page", () => {
    fake.aiDelay = 500; // long enough to see the pending state
    mountPage(<RecipeDisplay />);

    recipeCard("Pancakes").within(() => {
      cy.contains("button", "Add to shopping list")
        .should("have.attr", "aria-pressed", "false")
        .click();
      // Pending while the AI call runs, so it can't be clicked twice
      cy.contains("button", "Adding...").should("be.disabled");
    });

    // The service sent the card's ingredient text to Cloud Code...
    cy.wait("@parseIngredients").its("request.body").then((raw) => {
      expect(JSON.parse(raw).text).to.equal(PANCAKES.ingredients);
    });

    // ...then saved one ShoppingListItem per parsed ingredient, linked to the
    // recipe, owned by the user, and readable only by them
    cy.wait("@batch").its("request.body").then((raw) => {
      const { requests } = JSON.parse(raw);
      expect(requests).to.have.length(5);
      requests.forEach((r, i) => {
        expect(r.method).to.equal("POST");
        expect(r.body).to.include(AI_REPLIES[PANCAKES.ingredients][i]);
        expect(r.body.recipe).to.deep.equal(recipePointer(PANCAKES.objectId));
        expect(r.body.owner).to.deep.equal(userPointer);
        expect(r.body.ACL).to.deep.equal({ [USER_ID]: { read: true, write: true } });
      });
    });

    recipeCard("Pancakes")
      .contains("button", "Remove from shopping list")
      .should("have.attr", "aria-pressed", "true")
      .and("not.be.disabled");
    recipeCard("Cookies").contains("button", "Add to shopping list");

    // "Navigate" to the Shopping List page: it loads what was just saved
    mountPage(<ShoppingList />);

    cy.contains("h2", "Items (5)");
    expectRow("flour", "2 cups", "Pancakes");
    expectRow("egg", "2", "Pancakes");
    expectRow("milk", "1 cup", "Pancakes");
    expectRow("butter", "2 tbsp", "Pancakes");
    expectRow("salt", "as needed", "Pancakes");
    recipesOnList().contains("li", "Pancakes");
  });

  it("shows the Cloud Code error and saves nothing when the AI call fails", () => {
    fake.aiError = "The ingredient helper is busy. Please wait a minute and try again.";
    mountPage(<RecipeDisplay />);

    recipeCard("Pancakes").contains("button", "Add to shopping list").click();
    cy.wait("@parseIngredients");

    // The Parse.Error message from Cloud Code reaches the user
    cy.get('[role="alert"]').should(
      "have.text",
      `Couldn't update the shopping list for "Pancakes". ${fake.aiError}`
    );
    // The button goes back to normal, and nothing was saved or deleted
    recipeCard("Pancakes")
      .contains("button", "Add to shopping list")
      .should("have.attr", "aria-pressed", "false")
      .and("not.be.disabled");
    // The service asks the AI first, so when that fails it never gets as far as
    // deleting the recipe's old items or saving new ones
    cy.then(() => {
      expect(seen).not.to.include("GET classes/ShoppingListItem (one recipe)");
      expect(seen).not.to.include("POST batch");
      expect(db.items).to.deep.equal([]);
    });
  });

  it("combines matching ingredients from two recipes into one row", () => {
    mountPage(<RecipeDisplay />);

    recipeCard("Pancakes").contains("button", "Add to shopping list").click();
    recipeCard("Pancakes").contains("button", "Remove from shopping list");
    recipeCard("Cookies").contains("button", "Add to shopping list").click();
    recipeCard("Cookies").contains("button", "Remove from shopping list");

    mountPage(<ShoppingList />);

    // 9 saved items, 6 different ingredients
    cy.contains("h2", "Items (6)");
    expectRow("flour", "3.5 cups", "Pancakes, Cookies"); // same unit: added up
    expectRow("egg", "3", "Pancakes, Cookies"); // no unit: counted
    expectRow("butter", "2 tbsp + 1 cup", "Pancakes, Cookies"); // different units: kept apart
    expectRow("milk", "1 cup", "Pancakes");
    expectRow("sugar", "1 cup", "Cookies");
    recipesOnList().find("li").should("have.length", 2);
  });

  it("removes one combined row, then a whole recipe, and the server agrees", () => {
    seedRecipeItems(PANCAKES);
    seedRecipeItems(COOKIES);
    mountPage(<ShoppingList />);

    // The query only asks for the recipe's name, so recipe photos aren't downloaded
    cy.wait("@findItems").its("request.body").then((raw) => {
      const body = JSON.parse(raw);
      expect(body.include).to.equal("recipe");
      expect(body.keys).to.contain("recipe.name");
    });

    // Removing the "egg" row deletes the egg item from each recipe
    cy.contains("h2", "Items (6)");
    cy.get('button[aria-label="Remove egg from shopping list"]').click();
    cy.wait(["@deleteItem", "@deleteItem"]);
    noRow("egg");
    cy.contains("h2", "Items (5)");

    // Removing Cookies deletes only its items: shared rows drop back to the Pancakes amounts
    recipesOnList().contains("li", "Cookies").contains("button", "Remove recipe").click();
    cy.wait("@batch");
    cy.contains("h2", "Items (4)");
    noRow("sugar");
    expectRow("flour", "2 cups", "Pancakes");
    expectRow("butter", "2 tbsp", "Pancakes");
    recipesOnList().find("li").should("have.length", 1).and("contain", "Pancakes");

    // Reloading the page shows the same list, so the deletes really reached the server
    mountPage(<ShoppingList />);
    cy.contains("h2", "Items (4)");
    noRow("egg");
    expectRow("flour", "2 cups", "Pancakes");
    cy.then(() => {
      expect(db.items.some((item) => item.recipe?.objectId === COOKIES.objectId)).to.equal(false);
    });
  });

  it("adds typed-in items, combining them with recipe items", () => {
    seedRecipeItems(PANCAKES);
    fake.aiDelay = 500;
    mountPage(<ShoppingList />);

    cy.get("#add-item-text").type("2 cups milk, paper towels");
    cy.contains("form.add-item-form button", "Add").click();
    cy.contains("form.add-item-form button", "Adding...").should("be.disabled");

    cy.wait("@parseIngredients").its("request.body").then((raw) => {
      expect(JSON.parse(raw).text).to.equal("2 cups milk, paper towels");
    });
    // Typed-in items are saved without a recipe pointer
    cy.wait("@batch").its("request.body").then((raw) => {
      const { requests } = JSON.parse(raw);
      expect(requests).to.have.length(2);
      requests.forEach((r) => {
        expect(r.body).not.to.have.property("recipe");
        expect(r.body.owner).to.deep.equal(userPointer);
      });
    });

    cy.get("#add-item-text").should("have.value", ""); // cleared once saved
    expectRow("milk", "3 cups", "Pancakes, added by you");
    expectRow("paper towels", "as needed", "added by you");
    cy.contains("h2", "Items (6)");
    // Typed-in items aren't a recipe, so the recipe list doesn't change
    recipesOnList().find("li").should("have.length", 1);
  });

  it("keeps the typed text and shows the error when the AI call fails", () => {
    fake.aiError = "The ingredient helper is busy. Please wait a minute and try again.";
    mountPage(<ShoppingList />);

    cy.contains("Your shopping list is empty.");
    cy.get("#add-item-text").type("2 cups milk, paper towels{enter}");
    cy.wait("@parseIngredients");

    cy.get('[role="alert"]').should("have.text", `Couldn't add those items. ${fake.aiError}`);
    cy.get("#add-item-text").should("have.value", "2 cups milk, paper towels").and("not.be.disabled");
    cy.then(() => expect(seen).not.to.include("POST batch"));
  });

  it("deleting a recipe also removes its items from the shopping list", () => {
    seedRecipeItems(PANCAKES);
    seedRecipeItems(COOKIES);
    mountPage(<RecipeDisplay />);

    // The card's button state comes from the items loaded from the server
    recipeCard("Pancakes")
      .contains("button", "Remove from shopping list")
      .should("have.attr", "aria-pressed", "true");

    // Delete lives in the full-recipe window and asks for confirmation first
    recipeCard("Pancakes").contains("button", "Open").click();
    cy.get("dialog.recipe-detail").within(() => {
      cy.contains("button", "Delete").click();
      cy.contains("button", "Yes, delete").click();
    });
    cy.wait("@deleteRecipe");
    cy.get("dialog.recipe-detail").should("not.exist");
    // RecipeDisplay then asks the service to clear Pancakes' items (find + destroyAll)
    cy.wait("@batch").its("request.body").then((raw) => {
      const { requests } = JSON.parse(raw);
      expect(requests).to.have.length(5);
      requests.forEach((r) => expect(r.method).to.equal("DELETE"));
    });
    cy.contains("article.recipe-card h3", "Pancakes").should("not.exist");
    cy.get('[role="alert"]').should("not.exist");

    // The Shopping List page now only has the Cookies items
    mountPage(<ShoppingList />);
    cy.contains("h2", "Items (4)");
    expectRow("flour", "1.5 cups", "Cookies");
    noRow("milk");
    noRow("salt");
    recipesOnList().find("li").should("have.length", 1).and("contain", "Cookies");
  });
});
