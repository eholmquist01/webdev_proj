import { Link } from "react-router-dom";
import AuthLogout from "../Auth/AuthLogout";

const Header = () => (
  <header className="header">
    <nav>
      <ul>
        <li>
          <Link to="/main">Add Recipe</Link>
        </li>
        <li>
          <Link to="/RecipeDisplay">Recipes</Link>
        </li>
        <li>
          <Link to="/ShoppingList">Shopping List</Link>
        </li>
        <li>
          <AuthLogout />
        </li>
      </ul>
    </nav>
  </header>
);

export default Header;