@transactions
Feature: Transactions of an account
  As someone who keeps the household budget
  I want to enter, split, categorise, import and reconcile my transactions
  So that every account matches the bank

  Background:
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Transactions Practice"
    And I add the account "Everyday Checking" with a balance of "1,000.00"

  Scenario: Add a payment and a deposit
    When I add a transaction:
      | payee    | Corner Grocer |
      | notes    | Weekly shop   |
      | category | Food          |
      | payment  | 86.40         |
    And I add a transaction:
      | payee    | Example Payroll |
      | category | Income          |
      | deposit  | 3,200.00        |
    Then the account should list a transaction:
      | payee    | Corner Grocer |
      | category | Food          |
      | payment  | 86.40         |
    And the account "Everyday Checking" should have a balance of "4,113.60"

  Scenario: Change and categorise a transaction
    Given I add a transaction:
      | payee   | Corner Grocer |
      | payment | 20.00         |
    And the budget should report 1 uncategorized transaction
    When I change the notes of the transaction with the payee "Corner Grocer" to "Milk and bread"
    And I change the payment of the transaction with the payee "Corner Grocer" to "24.50"
    And I categorise the transaction with the payee "Corner Grocer" as "Food"
    Then the account should list a transaction:
      | payee    | Corner Grocer  |
      | notes    | Milk and bread |
      | category | Food           |
      | payment  | 24.50          |
    And the budget should report no uncategorized transactions

  Scenario: Split a transaction over two categories
    When I add a split transaction:
      | payee        | category | payment |
      | Market Stall |          | 50.00   |
      |              | Food     | 30.00   |
      |              | General  | 20.00   |
    Then the transaction with the payee "Market Stall" should be split into:
      | category | payment |
      | Food     | 30.00   |
      | General  | 20.00   |
    And the account "Everyday Checking" should have a balance of "950.00"

  Scenario: Import a bank statement as CSV, OFX and QIF
    When I import 3 transactions from the file "tests/fixtures/bank-statement.csv" into the account
    And I import 2 transactions from the file "tests/fixtures/bank-statement.ofx" into the account
    And I import the file "bank-statement.qif" into the account
    Then the account should list a transaction:
      | payee   | Example Refund  |
      | notes   | Returned kettle |
      | deposit | 19.99           |
    And the account should list a transaction:
      | payee   | Example Florist |
      | payment | 7.25            |
    And the account should list a transaction:
      | payee   | Example Bookshop |
      | payment | 15.00            |

  Scenario: Reconcile with the bank, off and then matching
    Given I import the file "bank-statement.csv" into the account
    And I add a transaction:
      | payee   | Corner Grocer |
      | payment | 10.00         |
    And the transaction with the payee "Corner Grocer" should be not cleared
    And the transaction with the payee "Example Refund" should be cleared
    When I reconcile the account with a bank balance of "1,000.00"
    Then the reconciliation should be off by "-3.49"
    When I exit the reconciliation
    And I reconcile the account with a bank balance of "1,003.49"
    Then the account should be all reconciled
    When I lock the reconciled transactions
    Then the transaction with the payee "Example Refund" should be reconciled
    And the transaction with the payee "Corner Grocer" should be not cleared
