# Next POS

A point-of-sale and accounting system for auto parts shops: **purchase, sales, inventory, accounting and reports** for many companies and stores.
Every voucher (purchase, sale, return, payment, receipt) updates the stock and posts its journal entry, so the accounting reports are always up to date.

![Sales Manage](docs/screenshots/sales/manage.png)

---

## Contents

- [Tech stack](#tech-stack)
- [Installation](#installation)
- [Modules and screenshots](#modules-and-screenshots)
  - [Sign in](#sign-in)
  - [User Roles](#user-roles)
  - [Soft Configure](#soft-configure)
  - [Purchases](#purchases)
  - [Inventory](#inventory)
  - [Sales](#sales)
  - [Accounting](#accounting)
- [How the main flows work](#how-the-main-flows-work)
- [Permissions](#permissions)
- [Project structure](#project-structure)
- [Development notes](#development-notes)

---

## Tech stack

| Part | Technology |
|---|---|
| Backend API | Laravel 12, PHP 8.2+ |
| Auth | Laravel Sanctum (Bearer token) |
| Roles / permissions | spatie/laravel-permission |
| Database | MySQL / MariaDB |
| Frontend | Next.js 15 (App Router), React 19, TypeScript |
| UI | Tailwind CSS 4, react-select, flatpickr, SweetAlert2, react-toastify |
| Tables | TanStack Table with column filters, merged rows, Copy / CSV / Excel / PDF export |

The frontend calls the API at `NEXT_PUBLIC_API_URL + /api/v1`.

---

## Installation

### Requirements
- PHP 8.2+ with the usual Laravel extensions (pdo_mysql, mbstring, openssl, …)
- Composer
- MySQL 8 / MariaDB 10.4+
- Node.js 20+ and npm

### 1. Backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Set the database in `backend/.env`:

```env
APP_URL=http://localhost:8000
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=multibrand_pos
DB_USERNAME=root
DB_PASSWORD=
SANCTUM_STATEFUL_DOMAINS=localhost,localhost:3000,127.0.0.1,127.0.0.1:3000
```

Create the tables and the base data, then start the API:

```bash
php artisan migrate
php artisan db:seed
php artisan serve        # http://localhost:8000
```

`db:seed` creates:
- the menus and permissions;
- the lookups;
- the scroll number codes;
- the base heads of the Chart of Accounts;
- the voucher types.

When `APP_ENV=local` it also creates a local admin user. See `database/seeders/LocalAdminSeeder.php` for its login.

> Run `php artisan db:seed --class=ModuleMenuPermissionSeeder` again after pulling a new module, so its menu and permissions are added. Then clear the permission cache with `php artisan permission:cache-reset`.

### 2. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env.local` if the API is not on `http://localhost:8000`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

```bash
npm run dev              # http://localhost:3000
```

For production:

```bash
npm run build
npm start
```

Also set `APP_ENV=production` and `APP_DEBUG=false` in `backend/.env`.

---

## Modules and screenshots

Every list page has column search, paging, and **Copy / CSV / Excel / PDF** export.
Every report has search conditions, summary cards, **Print** and **Excel**.
The screenshots below show the main screens with the sample data of the local database (company "Next Auto Parts Ltd").

### Sign in

Users sign in with email and password. The sidebar only shows the menus the user has permission for.

![Sign in](docs/screenshots/auth/signin.png)

---

### User Roles

| Page | What it does |
|---|---|
| Roles | Create roles and tick the permissions of each menu (`create / view / edit / delete`, plus `approve` where it applies). |
| Permissions | The list of all permissions, grouped by menu. |
| Users | Create users, link them to a company and store, give them roles or extra permissions. A company user only sees their own company's data. |

**Roles**

![Roles](docs/screenshots/authorization/roles.png)

**Users**

![Users](docs/screenshots/authorization/users.png)

---

### Soft Configure

The setup data that the other modules use.

| Page | What it does |
|---|---|
| Company | Name, email, phone, address and logo. The name and address are printed on every report and voucher. |
| Stores | The shops or warehouses of a company. |
| Store Location | Racks or places inside a store. Stock is kept per store and location. |
| Category, Sub-Category | Product groups. Each sub-category belongs to a category. |
| Units, Brands | Units of measure and product brands. |
| Products | Code, name, part number, category, sub-category, brand, unit, alert quantity and prices. |
| Product Report | The product list with search conditions, for print and Excel. |
| PP/SP Setup | Sets the purchase price (PP) and sale price (SP) of products. |
| Purchase Price, Sale Price | The price history of each product. |
| Lookups | Small lists used in the forms (payment types, banks and so on). |
| Scroll Number Setup | Month code, year code and prefix of every voucher number (PO, PR, SP, SI, SQ, SR, MR …). |

**Company**

![Company](docs/screenshots/configure/companies.png)

**Products**

![Products](docs/screenshots/configure/products.png)

**Scroll Number Setup**

![Scroll Number Setup](docs/screenshots/configure/scroll-setup.png)

---

### Purchases

| Page | What it does |
|---|---|
| Suppliers | Supplier list with opening due. |
| Purchase | Direct purchase, local or import, with weight and per-kg cost. A new PO is saved as pending. |
| Purchase Manage | View, edit, print and **approve**. Approve brings the stock in and posts the purchase journal. |
| Purchase Return, Purchase Return Manage | Returns products of an approved purchase to the supplier. |
| Supplier Payment, Supplier Payment Manage | Pays a supplier in cash or by bank and lowers the supplier due. |
| Reports | Purchase, Purchase Summary, Purchase Return, Payment, Supplier Ledger, Supplier Ledger Summary, Supplier Due, Supplier Info. |

**Purchase**

![Purchase](docs/screenshots/purchases/purchase.png)

**Purchase Manage**

![Purchase Manage](docs/screenshots/purchases/manage.png)

**Supplier Ledger**

![Supplier Ledger](docs/screenshots/purchases/report-supplier-ledger.png)

---

### Inventory

| Page | What it does |
|---|---|
| Inventory Stock | Every stock in and stock out, plus manual stock in / out (which also posts an inventory adjustment journal). |
| Inventory Barcode | Prints barcode labels. |
| Short List Order, Short List Order Manage | A list of products to order again. |
| Stock Transfer Entry, Stock Transfer Manage | Moves stock between stores and locations. |
| Assemble Entry / Manage | Makes one product from parts. The parts go out of stock and the new product comes in. |
| Disassemble Entry / Manage | Breaks a product back into its parts. |
| Audit Name Setup, Inventory Audit Entry, Inventory Audit Manage | Counts the real stock and compares it with the system stock. |
| Reports | Stock QTY, Stock Amount, Alert Quantity, Out Of Stock, Assemble / Disassemble. |

**Inventory Stock**

![Inventory Stock](docs/screenshots/inventory/stock.png)

**Stock Transfer Entry**

![Stock Transfer Entry](docs/screenshots/inventory/stock-transfer.png)

**Assemble Entry**

![Assemble Entry](docs/screenshots/inventory/assemble.png)

**Stock QTY Report**

![Stock QTY Report](docs/screenshots/inventory/report-stock-qty.png)

---

### Sales

| Page | What it does |
|---|---|
| Customers, Customers Contact | Customer list with due limit, and their contact persons. |
| Sales | Barcode based sales form: cash or due, due-limit check, overall discount and VAT %. A new SO is saved as pending. |
| Sales Manage | View, edit, print and **approve**. Approve takes the stock out, posts the sales journal and locks the SO. |
| Sales Quotation, Sales Quotation Manage | A price offer for a customer, printed as "SALES QUOTATION". It moves no stock and no accounts. |
| Sales Return, Sales Return Manage | Takes products of an approved sale back into stock. |
| Money Receipt, Money Receipt Manage | Receives money from a customer in cash or by bank and lowers the customer due. |
| Reports | Sales, Sales Summary, Sales Return, Collection, Invoice Wise Collection, Customer Due, Customer Ledger, Customer Ledger Summary, Customer Info. |

**Sales**

![Sales](docs/screenshots/sales/sale.png)

**Sales Manage**

![Sales Manage](docs/screenshots/sales/manage.png)

**Sales Quotation**

![Sales Quotation](docs/screenshots/sales/quotation.png)

**Money Receipt**

![Money Receipt](docs/screenshots/sales/money-receipt.png)

**Sales Report**

![Sales Report](docs/screenshots/sales/report-sales.png)

---

### Accounting

| Page | What it does |
|---|---|
| Chart Of Accounts | The account heads as a tree: groups, sub-groups and ledgers. |
| Chart Of AC Opening | Opening balance of each ledger. |
| Currency, Cost Category, Cost Center | Setup used by the vouchers. |
| Cheque Book, Cheque Book Delete History | Cheque books of each bank account, with their leaf numbers. |
| Voucher Type, Voucher Signatory Setup | Voucher types and the names printed in the signature boxes. |
| Voucher Entry | Cash Payment, Cash Receive, Bank Payment, Bank Receive, Contra and Journal. Debit and credit must be equal. |
| Voucher Manage | View, edit, print and approve the vouchers. |
| Cheque Entry | Records issued and received cheques. |
| Reports | Profit Loss, Day Book, Book Ledger, Daily Cash/Bank Statement, Group Ledger, Fixed Asset Schedule, Receipt And Payment Statement, Income Statement, Balance Sheet, Trial Balance, Trial Balance Two, Bank Cheque Book, Cheque Book Wise Payment, Cost Center Wise Expense, Account VS Cost Center Transactions, Voucher Entry Report, Advance Report. |

**Chart Of Accounts**

![Chart Of Accounts](docs/screenshots/accounting/chart-of-ac.png)

**Voucher Entry**

![Voucher Entry](docs/screenshots/accounting/voucher-entry.png)

**Profit Loss Report**

![Profit Loss Report](docs/screenshots/accounting/report-profit-loss.png)

**Balance Sheet**

![Balance Sheet](docs/screenshots/accounting/report-balance-sheet.png)

**Trial Balance**

![Trial Balance](docs/screenshots/accounting/report-trial-balance.png)

---

## How the main flows work

| Flow | What happens |
|---|---|
| **Purchase** | A new PO is pending. **Approve** brings the stock in (inventory and barcodes) and posts the purchase journal. |
| **Sale** | A new SO is pending and can be edited. **Approve** takes the stock out and posts the sales journal. The SO is then locked. |
| **Sales Quotation** | A price offer only. It saves the lines and prints "SALES QUOTATION". No stock or journal is touched. |
| **Returns** | Purchase or sales return puts the stock back (or out) and posts the return journal. |
| **Money Receipt / Supplier Payment** | Lowers the customer or supplier due and posts a cash or bank journal. |
| **Stock Transfer / Assemble / Disassemble / Manual stock** | Moves stock between stores and locations or between products. Manual stock in / out also posts an inventory adjustment journal. |
| **Voucher numbers** | Built from the prefix, the month code and the year code of *Scroll Number Setup*, plus a serial, e.g. `SQL001AR`. |
| **Totals with VAT** | Grand total − overall discount = total after discount. Plus VAT % gives the amount to pay. |

---

## Permissions

- Each menu item is seeded by `ModuleMenuPermissionSeeder` with permissions like `sale.create`, `sale.view`, `sale.edit`, `sale.delete`, `sale.approve`.
- Roles are given permissions on the **Roles** page. Users get roles, or extra permissions, on the **Users** page.
- The API checks the same permissions in each controller. Hiding a menu item is not the only protection.

---

## Project structure

```
next_pos/
├── backend/                      Laravel API
│   ├── app/
│   │   ├── Http/Controllers/api/ one folder per module:
│   │   │                         accounting, authorization, inventory, purchase,
│   │   │                         report, sales, softConfig
│   │   ├── Http/Requests/        form validation
│   │   ├── Models/               Eloquent models, per module
│   │   └── Services/             business logic (stock, journal, numbers, reports)
│   ├── database/migrations/      one table per migration file
│   ├── database/seeders/         menus + permissions, lookups, scroll codes,
│   │                             chart of accounts base heads, voucher types
│   └── routes/api.php            all routes under /api/v1
├── frontend/                     Next.js app
│   └── src/
│       ├── app/(admin)/          pages: authorization, configure, purchases,
│       │                         inventory, sales, accounting
│       ├── components/           form inputs, DataTable, modals, report parts
│       ├── services/             one API service per module
│       ├── layout/AppSidebar.tsx the menu, with the permission for each item
│       └── lib/                  api client, formatters, amount in words, print
└── docs/screenshots/             pictures used in this README, one folder per module
```

---

## Development notes

- **Checks** before a commit:
  ```bash
  cd frontend
  npx tsc --noEmit -p .
  npx eslint src
  ```
- **Code style**: plain, readable code. No `->when(fn)` chains, map/reduce shortcuts or nested ternaries.
- **Migrations**: one table per migration file.
- Build the setup modules a module needs before the module itself.
