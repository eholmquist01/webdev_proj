// Runs before every component spec. Adds cy.mount() for rendering React components.
import { mount } from "cypress/react";
import "parse";

Cypress.Commands.add("mount", mount);

// Set up Parse the same way src/index.jsx does, but pointed at a fake server.
// The services read window.Parse, so they work in tests without index.jsx.
// The fake keys and URL mean a request the tests forget to stub can never
// reach the real Back4App app (or spend AI credits); it just fails.
// Integration specs stub this URL (window.Parse.serverURL) with cy.intercept.
window.Parse.initialize("test-app-id", "test-js-key");
window.Parse.serverURL = "https://parse.test/parse";

// Demo mode, for showing the tests in the browser: `npm run cy:demo`.
// Pauses after every action and types one key at a time, so you can follow
// along. Off unless demoDelay (milliseconds) is set, so `npm test` stays fast.
// Only actions are slowed: queries like cy.get / cy.contains can't be.
const demoDelay = Number(Cypress.expose("demoDelay")) || 0;

if (demoDelay > 0) {
  for (const command of ["click", "type", "select", "clear"]) {
    Cypress.Commands.overwrite(command, (originalFn, subject, ...args) => {
      if (command === "type") {
        // args are [text, options]: slow the typing unless the test set its own delay
        args = [args[0], { delay: 100, ...args[1] }];
      }
      const result = originalFn(subject, ...args);
      // Returning a promise makes Cypress wait before the next command
      return new Promise((resolve) => setTimeout(() => resolve(result), demoDelay));
    });
  }
}
