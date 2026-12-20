@budget
Feature: The budget page
  As someone who keeps the household budget
  I want to give every pound a job, month by month
  So that I know what is left to spend in each category

  Scenario: The sample budget's month
    Given I sign in to the budget server as "administrator"
    When I open the budget file "Household Sample"
    Then the budget should show this month
    And the category "Groceries" should have "400.00" budgeted
    And the category "Groceries" should have "-150.55" spent
    And the category "Rent" should have "1,200.00" budgeted
    And the category "Dining Out" should roll over overspending
    And the category "Groceries" should not roll over overspending

  Scenario: Assign money to categories, and the rest carries over to next month
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Budget Practice"
    And I add the account "Everyday Checking" with a balance of "1,000.00"
    And I add a transaction:
      | payee    | Corner Grocer |
      | category | Food          |
      | payment  | 40.00         |
    And I switch to the "Budget" page
    Then the amount to budget should be "1,000.00"
    When I budget "300.00" for the category "Food"
    And I budget "150" for the category "Bills"
    Then the category "Food" should have "300.00" budgeted
    And the category "Food" should have "-40.00" spent
    And the category "Food" should have "260.00" as balance
    And the amount to budget should be "550.00"
    When I go to the next month of the budget
    Then the budget should show next month
    And the category "Food" should have "260.00" as balance
    When I go to the previous month of the budget
    Then the budget should show this month

  Scenario: Budget more than there is
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Budget Practice"
    When I budget "300.00" for the category "Food"
    Then the amount to budget should be "-300.00"

  Scenario: Roll overspending over to next month
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Budget Practice"
    And I add the account "Everyday Checking" with a balance of "500.00"
    And I add a transaction:
      | payee    | Harbor Cafe |
      | category | Food        |
      | payment  | 25.00       |
    And I switch to the "Budget" page
    When I turn on the overspending rollover of the category "Food"
    Then the category "Food" should roll over overspending
    And the category "Food" should have "-25.00" as balance
    When I go to the next month of the budget
    Then the category "Food" should have "-25.00" as balance
    When I go to this month of the budget
    And I turn off the overspending rollover of the category "Food"
    Then the category "Food" should not roll over overspending

  Scenario: Categories and groups
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "Budget Practice"
    When I add the category group "Hobbies"
    And I add the category "Paints" to the group "Hobbies"
    Then the budget should list the category "Paints" in the group "Hobbies"
    When I rename the category "Paints" to "Brushes"
    And I rename the category group "Hobbies" to "Crafts"
    Then the budget should list the category "Brushes" in the group "Crafts"
    And the budget should not list the category "Paints"
    When I remove the category "Brushes" from the budget
    And I remove the category group "Crafts" from the budget
    Then the budget should not list the category "Brushes"
    And the budget should not list the category group "Crafts"
    And the budget should list the category group "Usual Expenses"
