@accounts
Feature: Accounts of a budget
  As someone who keeps the household budget
  I want to add the accounts I hold and close the ones I give up
  So that the budget knows where my money is

  Scenario: The sample budget's accounts and totals
    Given I sign in to the budget server as "administrator"
    When I open the budget file "Household Sample"
    Then the account "Home Investment" should have a balance of "12,000.00"
    And the "Off budget" total should be "12,000.00"
    And the account "Old Wallet" should be closed
    And the account "Everyday Checking" should be open

  Scenario: Add an account on budget and one off budget
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Accounts Practice"
    When I add the account "Everyday Checking" with a balance of "1,500.00"
    And I add the off-budget account "Pension" with a balance of "8000"
    Then the account "Everyday Checking" should have a balance of "1,500.00"
    And the "On budget" total should be "1,500.00"
    And the "Off budget" total should be "8,000.00"
    And the "All accounts" total should be "9,500.00"

  Scenario: Close an account, moving its balance to another
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Accounts Practice"
    And I add the account "Everyday Checking" with a balance of "1000"
    And I add the account "Holiday Fund" with a balance of "250"
    When I close the account "Holiday Fund" moving its balance to "Everyday Checking"
    Then the account "Holiday Fund" should be closed
    And the account "Everyday Checking" should have a balance of "1,250.00"
    And the "On budget" total should be "1,250.00"
