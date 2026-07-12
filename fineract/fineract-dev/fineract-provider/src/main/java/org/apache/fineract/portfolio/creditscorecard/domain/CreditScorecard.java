/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.domain;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.util.Objects;
import org.apache.fineract.infrastructure.core.domain.AbstractAuditableCustom;
import org.apache.fineract.portfolio.loanaccount.domain.Loan;

@Entity
@Table(name = "m_credit_scorecard")
@jakarta.persistence.AttributeOverrides({
    @jakarta.persistence.AttributeOverride(name = "createdBy", column = @jakarta.persistence.Column(name = "created_by")),
    @jakarta.persistence.AttributeOverride(name = "createdDate", column = @jakarta.persistence.Column(name = "created_on_utc")),
    @jakarta.persistence.AttributeOverride(name = "lastModifiedBy", column = @jakarta.persistence.Column(name = "last_modified_by")),
    @jakarta.persistence.AttributeOverride(name = "lastModifiedDate", column = @jakarta.persistence.Column(name = "last_modified_on_utc"))
})
public class CreditScorecard extends AbstractAuditableCustom {

    @Column(name = "scorecard_scoring_method")
    private String scoringMethod;

    @Column(name = "scorecard_scoring_model")
    private String scoringModel;

    @OneToOne(cascade = CascadeType.ALL)
    @JoinColumn(name = "rule_based_scorecard_id", referencedColumnName = "id")
    private RuleBasedScorecard ruleBasedScorecard;

    @OneToOne(cascade = CascadeType.ALL)
    @JoinColumn(name = "stat_scorecard_id", referencedColumnName = "id")
    private StatScorecard statScorecard;

    @OneToOne(cascade = CascadeType.ALL)
    @JoinColumn(name = "ml_scorecard_id", referencedColumnName = "id")
    private MLScorecard mlScorecard;

    @OneToOne
    @JoinColumn(name = "loan_id")
    private Loan loan;

    public CreditScorecard() {
        //
    }

    public CreditScorecard(String scoringMethod, String scoringModel) {
        this.scoringMethod = scoringMethod;
        this.scoringModel = scoringModel;
    }

    public CreditScorecard(String scoringMethod, String scoringModel, RuleBasedScorecard ruleBasedScorecard,
            StatScorecard statScorecard,
            MLScorecard mlScorecard) {
        this.scoringMethod = scoringMethod;
        this.scoringModel = scoringModel;
        this.ruleBasedScorecard = ruleBasedScorecard;
        this.statScorecard = statScorecard;
        this.mlScorecard = mlScorecard;
    }

    public String getScoringMethod() {
        return scoringMethod;
    }

    public void setScoringMethod(String scoringMethod) {
        this.scoringMethod = scoringMethod;
    }

    public String getScoringModel() {
        return scoringModel;
    }

    public void setScoringModel(String scoringModel) {
        this.scoringModel = scoringModel;
    }

    public RuleBasedScorecard getRuleBasedScorecard() {
        return ruleBasedScorecard;
    }

    public void setRuleBasedScorecard(RuleBasedScorecard ruleBasedScorecard) {
        this.ruleBasedScorecard = ruleBasedScorecard;
    }

    public StatScorecard getStatScorecard() {
        return statScorecard;
    }

    public void setStatScorecard(StatScorecard statScorecard) {
        this.statScorecard = statScorecard;
    }

    public MLScorecard getMlScorecard() {
        return mlScorecard;
    }

    public void setMlScorecard(MLScorecard mlScorecard) {
        this.mlScorecard = mlScorecard;
    }

    public Loan getLoan() {
        return loan;
    }

    public void setLoan(Loan loan) {
        this.loan = loan;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof CreditScorecard)) {
            return false;
        }
        CreditScorecard that = (CreditScorecard) o;
        return Objects.equals(scoringMethod, that.scoringMethod) && Objects.equals(scoringModel, that.scoringModel)
                && Objects.equals(ruleBasedScorecard, that.ruleBasedScorecard)
                && Objects.equals(statScorecard, that.statScorecard)
                && Objects.equals(mlScorecard, that.mlScorecard) && Objects.equals(loan, that.loan);
    }

    @Override
    public int hashCode() {
        return Objects.hash(scoringMethod, scoringModel, ruleBasedScorecard, statScorecard, mlScorecard, loan);
    }

    @Override
    public String toString() {
        return "CreditScorecard{" + "scoringMethod='" + scoringMethod + '\'' + ", scoringModel='" + scoringModel + '\''
                + ", ruleBasedScorecard=" + ruleBasedScorecard + ", statScorecard=" + statScorecard + ", mlScorecard="
                + mlScorecard + ", loan=" + loan + '}';
    }
}
