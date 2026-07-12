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
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.Objects;
import com.google.gson.annotations.Expose;
import org.apache.fineract.infrastructure.core.domain.AbstractPersistableCustom;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature;

@Entity
@Table(name = "m_scorecard_feature_criteria_score")
public class FeatureCriteriaScore extends AbstractPersistableCustom<Long> {

    @OneToOne(cascade = CascadeType.ALL)
    @JoinColumn(name = "product_loan_scorecard_feature_id", referencedColumnName = "id")
    @Expose(serialize = false, deserialize = false)
    private LoanProductScorecardFeature feature;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "rule_based_scorecard_id")
    @Expose(serialize = false, deserialize = false)
    private RuleBasedScorecard ruleBasedScorecard;

    @Column(name = "value", nullable = false)
    private String value;

    @Column(name = "score")
    private BigDecimal score;

    @Column(name = "color")
    private String color;

    
    
    @jakarta.persistence.Transient
    private String featureName;

    public FeatureCriteriaScore() {
        //
    }

    public FeatureCriteriaScore(LoanProductScorecardFeature feature, String value) {
        this.feature = feature;
        this.value = value;
        // Store feature name to avoid losing it when we clear reference
        if (feature != null && feature.getScorecardFeature() != null) {
            this.featureName = feature.getScorecardFeature().getName();
        }
    }

    public FeatureCriteriaScore(LoanProductScorecardFeature feature, BigDecimal score, String color) {
        this.feature = feature;
        this.score = score;
        this.color = color;
        // Store feature name
        if (feature != null && feature.getScorecardFeature() != null) {
            this.featureName = feature.getScorecardFeature().getName();
        }
    }

    public LoanProductScorecardFeature getFeature() {
        return feature;
    }

    public String getValue() {
        return value;
    }

    public BigDecimal getScore() {
        return score;
    }

    public String getColor() {
        return color;
    }
    
    public String getFeatureName() {
        return featureName;
    }
    
    public void setFeatureName(String featureName) {
        this.featureName = featureName;
    }
    
    public void setValue(String value) {
        this.value = value;
    }
    

    public void setRuleBasedScorecard(RuleBasedScorecard ruleBasedScorecard) {
        this.ruleBasedScorecard = ruleBasedScorecard;
    }

    public void setFeature(LoanProductScorecardFeature feature) {
        this.feature = feature;
    }

    public void setScore(final BigDecimal score, final String color) {
        this.score = score;
        this.color = color;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof FeatureCriteriaScore)) {
            return false;
        }
        FeatureCriteriaScore that = (FeatureCriteriaScore) o;
        return Objects.equals(feature, that.feature) && Objects.equals(value, that.value) && Objects.equals(score, that.score)
                && Objects.equals(color, that.color);
    }

    @Override
    public int hashCode() {
        return Objects.hash(feature, value, score, color);
    }

    @Override
    public String toString() {
        // Use featureName to avoid StackOverflow when logging
        String fName = (featureName != null) ? featureName : 
                       ((feature != null && feature.getScorecardFeature() != null) ? feature.getScorecardFeature().getName() : "null");
        return "FeatureCriteriaScore{" + "id=" + getId() + ", feature='" + fName + "', value='" + value + "', score=" + score + ", color='" + color + "'}";
    }
}
