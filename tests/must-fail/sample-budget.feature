@must-fail
Feature: Assertions on the sample budget that must fail
  Each scenario asserts something that is not true on the sample budget; its last step must fail with the message
  its description announces and a hint. tests/check-must-fail.js runs them. They only read the budget.

  Background:
    Given I sign in to the budget server as "administrator"

  Scenario: A file the server does not hold
    Fails with: The budget files list has no file "Missing Budget".
    When I open the budget file "Missing Budget"

  Scenario: A file the list does not show
    Fails with: The budget files list does not show "Missing Budget".
    Then the budget files list should show "Missing Budget"

  Scenario: A wrong budget name
    Fails with: The open budget file is "Household Sample", not "Other Budget".
    When I open the budget file "Household Sample"
    Then the open budget file should be "Other Budget"

  Scenario: A wrong account balance
    Fails with: The account "Home Investment" has a balance of 12,000.00, not 11,000.00.
    When I open the budget file "Household Sample"
    Then the account "Home Investment" should have a balance of "11,000.00"

  Scenario: A wrong total
    Fails with: The "Off budget" total is 12,000.00, not 1.00.
    When I open the budget file "Household Sample"
    Then the "Off budget" total should be "1.00"

  Scenario: An open account said to be closed
    Fails with: The account "Everyday Checking" is open, not closed.
    When I open the budget file "Household Sample"
    Then the account "Everyday Checking" should be closed

  Scenario: An account the budget does not have
    Fails with: The sidebar lists no account "Swiss Vault".
    When I open the budget file "Household Sample"
    And I open the account "Swiss Vault"

  Scenario: A transaction that is not there
    Fails with: The account lists no transaction with payee Corner Grocer, payment 99.99.
    When I open the budget file "Household Sample"
    And I open the account "Everyday Checking"
    Then the account should list a transaction:
      | payee   | Corner Grocer |
      | payment | 99.99         |

  Scenario: A transaction that is there
    Fails with: The account lists 6 transaction(s) with the payee "Corner Grocer".
    When I open the budget file "Household Sample"
    And I open the account "Everyday Checking"
    Then the account should not list a transaction with the payee "Corner Grocer"

  Scenario: A transaction that is not split
    Fails with: The transaction with the payee "Corner Grocer" is not split (its category is "Groceries").
    When I open the budget file "Household Sample"
    And I open the account "Everyday Checking"
    Then the transaction with the payee "Corner Grocer" should be split into:
      | category | payment |
      | Food     | 1.00    |
      | General  | 1.00    |

  Scenario: A wrong cleared state
    Fails with: The transaction with the payee "Corner Grocer" is cleared, not reconciled.
    When I open the budget file "Household Sample"
    And I open the account "Everyday Checking"
    Then the transaction with the payee "Corner Grocer" should be reconciled

  Scenario: Uncategorised transactions the budget does not have
    Fails with: The budget reports no uncategorized transaction(s), not 3.
    When I open the budget file "Household Sample"
    Then the budget should report 3 uncategorized transactions

  Scenario: A reconciliation that was not started
    Fails with: The account is not being reconciled.
    When I open the budget file "Household Sample"
    And I open the account "Everyday Checking"
    Then the account should be all reconciled

  Scenario: A wrong budgeted amount
    Fails with: The category "Groceries" has 400.00 budgeted, not 500.00.
    When I open the budget file "Household Sample"
    Then the category "Groceries" should have "500.00" budgeted

  Scenario: A category the budget does not have
    Fails with: The budget lists no category "Yachts".
    When I open the budget file "Household Sample"
    Then the budget should list the category "Yachts"

  Scenario: A category in another group
    Fails with: The category "Groceries" is in the group "Everyday", not "Home".
    When I open the budget file "Household Sample"
    Then the budget should list the category "Groceries" in the group "Home"

  Scenario: A wrong month
    Fails with: The budget page shows
    When I open the budget file "Household Sample"
    Then the budget should show next month

  Scenario: A rollover that is not on
    Fails with: The category "Groceries" does not roll over its overspending.
    When I open the budget file "Household Sample"
    Then the category "Groceries" should roll over overspending

  Scenario: A wrong amount to budget
    Fails with: The amount to budget is
    When I open the budget file "Household Sample"
    Then the amount to budget should be "123,456.78"
